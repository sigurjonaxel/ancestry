#!/usr/bin/env python3
"""
Automated Íslendingabók Kinship Tracer for Saga (p50, $0 cost).

Supports tracing between ANY two Icelanders visible to either Sigurjón's or Lóa's
Íslendingabók accounts (including two people where neither is the logged-in user!)
by fetching 4-generation /tree-vertical ancestor trees and intersecting their Framætt.

Usage:
  # Process pending cloud trace requests (dry-run / display only):
  .venv/bin/python run_ib_trace_queue.py --from-cloud

  # Process pending cloud trace requests, merge connecting ancestors into ancestry.db,
  # mark complete in Firebase Cloud, and rebuild docs/static_data.enc:
  .venv/bin/python run_ib_trace_queue.py --from-cloud --save

  # Trace any two people on demand by name (with optional birth year):
  .venv/bin/python run_ib_trace_queue.py --a "Erla Þórhildur Sigurjónsdóttir 1944" --b "Svana Sigtryggsdóttir 1953"

  # Trace directly by Íslendingabók indId:
  .venv/bin/python run_ib_trace_queue.py --ind-a 1757038 --ind-b 8145598 --max-gen 8
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import html as html_lib
import json
import os
import re
import sqlite3
import ssl
import subprocess
import sys
import time
import unicodedata
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

from bs4 import BeautifulSoup
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC
from dotenv import load_dotenv
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent
DB_PATH = ROOT / "ancestry.db"
load_dotenv(ROOT / ".env")

KNOWN_ROOT_INDS = {
    "sigurjon": "6980228",
    "loa": "8145598",
}


def norm(s: str) -> str:
    s = unicodedata.normalize("NFD", str(s or ""))
    s = "".join(c for c in s if unicodedata.category(c) != "Mn")
    s = s.replace("ð", "d").replace("Ð", "d").replace("þ", "th").replace("Þ", "th")
    s = s.replace("ø", "o").replace("Ø", "o").replace("ö", "o").replace("Ö", "o")
    return re.sub(r"\s+", " ", s.strip().lower())


def extract_year(s: str) -> str:
    m = re.search(r"\b(1[4-9]\d{2}|20[0-2]\d)\b", str(s or ""))
    return m.group(1) if m else ""


def guess_sex(name: str) -> str:
    n = (name or "").strip().lower()
    if n.endswith("dóttir") or n.endswith("dottir"):
        return "F"
    if n.endswith("son"):
        return "M"
    return ""


def describe_icelandic_kinship(d_a: int, d_b: int, lca_count: int = 1) -> str:
    if d_a == 0 and d_b == 0:
        return "Sami einstaklingur"
    if d_a == 0 or d_b == 0:
        gen = max(d_a, d_b)
        return f"Beinn ættliður ({gen} kynslóð{'ir' if gen != 1 else ''} á milli)"
    if d_a == 1 and d_b == 1:
        return "Alsystkini" if lca_count >= 2 else "Hálfsystkini"
    if d_a == d_b:
        cousins = {
            2: "Systkinabörn (2. liður)",
            3: "Þremenningar (3. liður)",
            4: "Fjórmenningar (4. liður)",
            5: "Fimmmenningar (5. liður)",
            6: "Sexmenningar (6. liður)",
            7: "Sjömenningar (7. liður)",
            8: "Áttmenningar (8. liður)",
            9: "Nímenningar (9. liður)",
            10: "Tímenningar (10. liður)",
        }
        return cousins.get(d_a, f"Skyld í {d_a}. lið")
    mn, mx = min(d_a, d_b), max(d_a, d_b)
    ords = {
        1: "fyrsta", 2: "öðrum", 3: "þriðja", 4: "fjórða", 5: "fimmta",
        6: "sjötta", 7: "sjöunda", 8: "áttunda", 9: "níunda", 10: "tíunda",
        11: "ellefta", 12: "tólfta",
    }
    if mn in ords and mx in ords:
        return f"Skyld í {ords[mn]} og {ords[mx]} lið ({d_a} ↔ {d_b})"
    return f"Skyld í {mn}. og {mx}. lið ({d_a} ↔ {d_b})"


class IBAccountSession:
    """Authenticated Íslendingabók session using Playwright browser context + fast ctx.request HTTP."""

    def __init__(self, pw, label: str, username: str, password: str):
        self.pw = pw
        self.label = label
        self.username = username
        self.password = password
        self.browser = None
        self.ctx = None
        self.page = None
        self.tree_cache: dict[str, dict] = {}

    def login(self) -> bool:
        if not self.username or not self.password:
            return False
        self.browser = self.pw.chromium.launch(headless=True)
        self.ctx = self.browser.new_context(
            ignore_https_errors=True,
            user_agent="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        )
        self.page = self.ctx.new_page()
        self.page.goto("https://www.islendingabok.is/login", timeout=30000)
        self.page.wait_for_timeout(600)
        if self.page.locator('input[name="islendingabok-user"]').count() > 0:
            self.page.fill('input[name="islendingabok-user"]', self.username)
            self.page.fill('input[name="islendingabok-password"]', self.password)
            self.page.click('button:has-text("Innskrá"), input[type="submit"]')
            self.page.wait_for_timeout(2500)
        return "login" not in self.page.url.lower()

    def close(self) -> None:
        try:
            if self.ctx:
                self.ctx.close()
            if self.browser:
                self.browser.close()
        except Exception:
            pass

    def get_html(self, path_and_query: str) -> str:
        url = path_and_query if path_and_query.startswith("http") else f"https://www.islendingabok.is/{path_and_query.lstrip('/')}"
        resp = self.ctx.request.get(url, timeout=20000)
        return resp.text()

    def search_person(self, query: str, expected_year: str = "") -> tuple[str | None, str]:
        """Search Íslendingabók via /front search box and return (indId, matched_name)."""
        q_clean = query.strip()
        q_search = f"{q_clean} {expected_year}".strip() if (expected_year and expected_year not in q_clean) else q_clean
        try:
            self.page.goto("https://www.islendingabok.is/front", timeout=20000)
            self.page.wait_for_timeout(400)
            inp = self.page.locator('input[name="find"]').first
            inp.fill(q_search)
            inp.press("Enter")
            self.page.wait_for_timeout(1600)
            body = self.page.content()
        except Exception:
            return None, ""

        soup = BeautifulSoup(body, "html.parser")
        target_norm = norm(re.sub(r"\b\d{4}\b", "", q_clean))
        best = None
        # Each search result card contains the person's name + birth date + links/onclick with indId=
        cards = soup.select("article, .cmp-card, .search-result, li")
        if not cards:
            cards = [soup]
        for card in cards:
            card_html = str(card)
            m = re.search(r"indId=(\d+)", card_html)
            if not m:
                continue
            ind_id = m.group(1)
            row_txt = re.sub(r"\s+", " ", card.get_text(" ", strip=True))
            row_norm = norm(row_txt)
            yr_ok = (not expected_year) or (expected_year in row_txt)
            # Extract clean name (strip trailing dates & action buttons)
            nm = re.sub(r"\s*(?:\d{1,2}\.\s*[a-záðéíóúýþæö]+\.?\s*)?\d{4}.*", "", row_txt, flags=re.I)
            nm = re.sub(r"\s*(?:Sjá nánar|Bera saman).*", "", nm, flags=re.I).strip()
            if target_norm and target_norm in row_norm and yr_ok:
                return ind_id, nm or q_clean
            if best is None and yr_ok and nm:
                best = (ind_id, nm)
        if best:
            return best
        # Fallback: single exact result on page
        all_ids = list(dict.fromkeys(re.findall(r"indId=(\d+)", body)))
        if len(all_ids) == 1:
            return all_ids[0], re.sub(r"\s*\b\d{4}\b", "", q_clean).strip()
        return None, ""

    def fetch_tree_vertical(self, ind_id: str) -> dict:
        """
        Parse /tree-vertical?indId=X into exact 4-generation ancestor nodes & parent links.
        Returns { 'root': {...}, 'nodes': {indId: {...}}, 'parents': {childId: (fatherId, motherId)}, 'leaves': [...] }
        """
        if ind_id in self.tree_cache:
            return self.tree_cache[ind_id]

        raw_html = self.get_html(f"/tree-vertical?indId={ind_id}")
        soup = BeautifulSoup(raw_html, "html.parser")

        nodes: dict[str, dict] = {}
        parents: dict[str, tuple[str | None, str | None]] = {}

        # Extract root info
        root_card = soup.select_one(".cmp-tree__card")
        root_name = ""
        root_birth = ""
        root_death = ""
        if root_card:
            h = root_card.select_one(".cmp-tree__image-text, .fn, h1, h2")
            if h:
                root_name = re.sub(r"\s+", " ", h.get_text(" ", strip=True))
            if not root_name:
                a_root = root_card.select_one("a[href*='indId=']")
                if a_root:
                    root_name = re.sub(r"\s+", " ", a_root.get_text(" ", strip=True))
            desc = root_card.select_one(".cmp-desc")
            if desc:
                root_birth = re.sub(r"\s+", " ", desc.get_text(" ", strip=True))
            # Strip dates accidentally concatenated onto root_name
            m_rd = re.search(r"((?:\d{1,2}\.\s*[a-záðéíóúýþæö]+\.?\s*)?\d{4}(?:\s*-\s*(?:\d{1,2}\.\s*[a-záðéíóúýþæö]+\.?\s*)?\d{4})?)", root_name, flags=re.I)
            if m_rd:
                d_part = m_rd.group(1)
                root_name = root_name[:m_rd.start()].strip()
                if " - " in d_part:
                    root_birth, root_death = [x.strip() for x in d_part.split(" - ", 1)]
                elif not root_birth:
                    root_birth = d_part.strip()
        nodes[ind_id] = {
            "indId": ind_id,
            "name": root_name or f"indId:{ind_id}",
            "birth": root_birth,
            "death": root_death,
            "birth_year": extract_year(root_birth),
            "death_year": extract_year(root_death),
            "has_more": True,
        }

        cols = soup.select(".cmp-tree__col")
        col_ids: list[list[str | None]] = []

        def parse_article(art) -> str | None:
            if art is None:
                return None
            cls_list = art.get("class") or []
            if "cmp-card--no-data" in cls_list:
                return None
            onclick = art.get("onclick") or ""
            m = re.search(r"indId=(\d+)", onclick)
            if not m:
                a_tag = art.select_one('a[href*="indId="]')
                if a_tag:
                    m = re.search(r"indId=(\d+)", a_tag.get("href") or "")
            if not m:
                return None

            cid = m.group(1)
            tip_raw = art.get("data-tippy-content") or ""
            tip_unesc = html_lib.unescape(tip_raw)
            tip_soup = BeautifulSoup(tip_unesc, "html.parser") if tip_unesc else None

            full_name = ""
            if tip_soup and tip_soup.find("strong"):
                full_name = re.sub(r"\s+", " ", tip_soup.find("strong").get_text(" ", strip=True))
            if not full_name:
                name_spans = [s.get_text(strip=True) for s in art.select("span.name") if s.get_text(strip=True)]
                if name_spans:
                    full_name = " ".join(name_spans)
            if not full_name:
                fn_el = art.select_one(".fn")
                full_name = re.sub(r"\s+", " ", fn_el.get_text(" ", strip=True)) if fn_el else ""
            full_name = re.sub(r"\s+(?:í\s+[a-záðéíóúýþæö]+\.?|um|f\.|d\.)\s*$", "", full_name, flags=re.I).strip()

            date_txt = ""
            if tip_soup:
                div_txt = re.sub(r"\s+", " ", tip_soup.get_text(" | ", strip=True))
                if full_name and div_txt.startswith(full_name):
                    date_txt = div_txt[len(full_name):].strip(" |")
                elif re.search(r"\b1[4-9]\d{2}\b|\b20[0-2]\d\b", div_txt):
                    date_txt = div_txt
            if not date_txt:
                desc_el = art.select_one("p.cmp-desc, .bday, .dates")
                if desc_el:
                    date_txt = re.sub(r"\s+", " ", desc_el.get_text(" ", strip=True))
                else:
                    full_card_txt = re.sub(r"\s+", " ", art.get_text(" ", strip=True))
                    dm = re.search(r"((?:\d{1,2}\.\s*[a-záðéíóúýþæö]+\.?\s*)?\d{4}(?:\s*-\s*(?:\d{1,2}\.\s*[a-záðéíóúýþæö]+\.?\s*)?\d{4})?)", full_card_txt, flags=re.I)
                    if dm:
                        date_txt = dm.group(1)

            birth_str, death_str = "", ""
            if " - " in date_txt:
                parts = date_txt.split(" - ", 1)
                birth_str, death_str = parts[0].strip(), parts[1].strip()
            elif date_txt:
                birth_str = date_txt.strip()

            has_more = ("has-father" in cls_list) or ("has-mother" in cls_list)
            nodes[cid] = {
                "indId": cid,
                "name": full_name or f"indId:{cid}",
                "birth": birth_str,
                "death": death_str,
                "birth_year": extract_year(birth_str),
                "death_year": extract_year(death_str),
                "has_more": has_more,
            }
            return cid

        for ci, col in enumerate(cols[:4]):
            expected_pairs = 2 ** ci
            connects = col.select(".cmp-tree__connect")
            ids_in_col: list[str | None] = []
            for pair_idx in range(expected_pairs):
                if pair_idx < len(connects):
                    arts = connects[pair_idx].select("article.cmp-card")
                    f_id = parse_article(arts[0]) if len(arts) >= 1 else None
                    m_id = parse_article(arts[1]) if len(arts) >= 2 else None
                    ids_in_col.extend([f_id, m_id])
                else:
                    ids_in_col.extend([None, None])
            col_ids.append(ids_in_col)

        # Wire parent pointers across columns
        if len(col_ids) >= 1:
            parents[ind_id] = (col_ids[0][0], col_ids[0][1])
        for ci in range(len(col_ids) - 1):
            cur_col = col_ids[ci]
            nxt_col = col_ids[ci + 1]
            for i, cid in enumerate(cur_col):
                if cid:
                    f_id = nxt_col[2 * i] if 2 * i < len(nxt_col) else None
                    m_id = nxt_col[2 * i + 1] if 2 * i + 1 < len(nxt_col) else None
                    parents[cid] = (f_id, m_id)

        leaves = []
        if len(col_ids) >= 4:
            for lid in col_ids[3]:
                if lid and nodes.get(lid, {}).get("has_more"):
                    leaves.append(lid)

        result = {"root": nodes[ind_id], "nodes": nodes, "parents": parents, "leaves": leaves}
        self.tree_cache[ind_id] = result
        return result


def expand_ancestors_up_to(session: IBAccountSession, root_ind: str, max_gen: int = 8) -> tuple[dict[str, dict], dict[str, tuple[str | None, str | None]]]:
    """
    Expand Framætt up to max_gen generations (in 4-generation leaps via /tree-vertical).
    Returns (all_nodes, parent_map).
    """
    all_nodes: dict[str, dict] = {}
    parent_map: dict[str, tuple[str | None, str | None]] = {}
    expanded: set[str] = set()

    # Wave 1: generations 0..4 (1 request)
    t0 = session.fetch_tree_vertical(root_ind)
    all_nodes.update(t0["nodes"])
    parent_map.update(t0["parents"])
    expanded.add(root_ind)

    frontier = [lid for lid in t0["leaves"] if lid not in expanded]
    cur_depth = 4

    while cur_depth < max_gen and frontier:
        batch = list(dict.fromkeys(frontier))
        next_frontier: list[str] = []
        for lid in batch:
            expanded.add(lid)
            try:
                sub = session.fetch_tree_vertical(lid)
                for k, v in sub["nodes"].items():
                    if k not in all_nodes or len(v.get("name", "")) > len(all_nodes[k].get("name", "")):
                        all_nodes[k] = v
                for k, v in sub["parents"].items():
                    if k not in parent_map or (parent_map[k] == (None, None) and v != (None, None)):
                        parent_map[k] = v
                for nl in sub["leaves"]:
                    if nl not in expanded:
                        next_frontier.append(nl)
            except Exception:
                pass
        frontier = next_frontier
        cur_depth += 4

    return all_nodes, parent_map


def collect_paths_bfs(start_id: str, parent_map: dict[str, tuple[str | None, str | None]], max_depth: int = 16) -> dict[str, list[str]]:
    """BFS upward from start_id returning {ancestor_indId: [start_id, ..., ancestor_indId]}."""
    paths: dict[str, list[str]] = {start_id: [start_id]}
    queue = [start_id]
    while queue:
        cur = queue.pop(0)
        p = paths[cur]
        if len(p) - 1 >= max_depth:
            continue
        f_id, m_id = parent_map.get(cur, (None, None))
        for par in (f_id, m_id):
            if par and par not in paths:
                paths[par] = p + [par]
                queue.append(par)
    return paths


def canonical_ancestor_key(node: dict, same_session: bool) -> str | None:
    if same_session:
        return node.get("indId")
    nm = norm(node.get("name", ""))
    by = str(node.get("birth_year") or "").strip()
    dy = str(node.get("death_year") or "").strip()
    if not nm or not by:
        return None
    return f"{nm}|{by}|{dy}"


def find_minimal_lcas(
    ind_a: str,
    ind_b: str,
    nodes_a: dict[str, dict],
    nodes_b: dict[str, dict],
    parent_map_a: dict[str, tuple[str | None, str | None]],
    parent_map_b: dict[str, tuple[str | None, str | None]],
    max_gen: int,
    same_session: bool = True,
) -> list[dict]:
    paths_a = collect_paths_bfs(ind_a, parent_map_a, max_gen)
    paths_b = collect_paths_bfs(ind_b, parent_map_b, max_gen)

    # Map canonical key -> list of indIds in A and B (handles per-account obfuscated indIds!)
    map_a: dict[str, str] = {}
    for aid in paths_a:
        k = canonical_ancestor_key(nodes_a.get(aid, {"indId": aid}), same_session)
        if k and (k not in map_a or len(paths_a[aid]) < len(paths_a[map_a[k]])):
            map_a[k] = aid

    map_b: dict[str, str] = {}
    for bid in paths_b:
        k = canonical_ancestor_key(nodes_b.get(bid, {"indId": bid}), same_session)
        if k and (k not in map_b or len(paths_b[bid]) < len(paths_b[map_b[k]])):
            map_b[k] = bid

    common_keys = set(map_a.keys()) & set(map_b.keys())
    if not common_keys:
        return []

    candidates = []
    for ck in common_keys:
        aid, bid = map_a[ck], map_b[ck]
        pa, pb = paths_a[aid], paths_b[bid]
        candidates.append({
            "key": ck,
            "lca_id": aid,
            "lca_id_b": bid,
            "d_a": len(pa) - 1,
            "d_b": len(pb) - 1,
            "total": (len(pa) - 1) + (len(pb) - 1),
            "path_a": pa,
            "path_b": pb,
        })

    # Keep only minimal LCAs (drop any ancestor that lies above another common ancestor on BOTH paths)
    minimal = []
    for c in candidates:
        redundant = False
        for o in candidates:
            if o["key"] == c["key"]:
                continue
            f_a, m_a = parent_map_a.get(o["lca_id"], (None, None))
            f_b, m_b = parent_map_b.get(o["lca_id_b"], (None, None))
            if c["lca_id"] in (f_a, m_a) or c["lca_id_b"] in (f_b, m_b):
                redundant = True
                break
            if o["lca_id"] in c["path_a"] and o["lca_id_b"] in c["path_b"]:
                redundant = True
                break
        if not redundant:
            minimal.append(c)

    minimal.sort(key=lambda x: (x["total"], max(x["d_a"], x["d_b"])))
    return minimal


def merge_path_into_db(conn: sqlite3.Connection, tree_id: str, path_inds: list[str], nodes: dict[str, dict], parent_map: dict[str, tuple[str | None, str | None]], anchor_db_id: str | None = None) -> tuple[int, int]:
    """Merge a verified ancestor path [descendant, ..., lca] into ancestry.db (deduplicated)."""
    added_people = 0
    added_links = 0

    def find_or_insert(ind_id: str, forced_id: str | None = None) -> str:
        nonlocal added_people
        if forced_id:
            r = conn.execute("SELECT id FROM people WHERE tree_id=? AND id=?", (tree_id, forced_id)).fetchone()
            if r:
                return r[0]
        cand_id = f"I_IB_{tree_id}_{ind_id}"
        r = conn.execute("SELECT id FROM people WHERE tree_id=? AND id=?", (tree_id, cand_id)).fetchone()
        if r:
            return r[0]
        meta = nodes.get(ind_id, {})
        nm = (meta.get("name") or f"indId:{ind_id}").strip()
        by = meta.get("birth_year") or ""
        nn = norm(nm)
        for eid, ename, eyear in conn.execute("SELECT id, name, birth_year FROM people WHERE tree_id=?", (tree_id,)):
            if norm(ename) == nn and (not by or not eyear or str(eyear).strip() == by):
                return eid
        parts = nm.split()
        given = " ".join(parts[:-1]) if len(parts) > 1 else nm
        surname = parts[-1] if len(parts) > 1 else ""
        bdate = meta.get("birth") or None
        ddate = meta.get("death") or None
        dy = meta.get("death_year") or None
        sx = guess_sex(nm)
        notes = f"# {nm}\n\n## 1. Yfirlit & Fjölskylduhagir\n{nm} ({bdate or by or '?'} – {ddate or dy or ''}).\n\n## 3. Staðfestar heimildir\n- **Íslendingabók** (indId {ind_id})\n"
        conn.execute(
            """INSERT INTO people (id, tree_id, name, given_names, surname, sex, birth_date, birth_year, death_date, death_year, notes, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)""",
            (cand_id, tree_id, nm, given, surname, sx, bdate, by or None, ddate, dy, notes),
        )
        added_people += 1
        return cand_id

    db_ids = []
    for idx, ind in enumerate(path_inds):
        db_ids.append(find_or_insert(ind, forced_id=anchor_db_id if idx == 0 else None))

    for i in range(len(path_inds) - 1):
        child_ind, par_ind = path_inds[i], path_inds[i + 1]
        child_db, par_db = db_ids[i], db_ids[i + 1]
        f_id, m_id = parent_map.get(child_ind, (None, None))
        par_role = "mother" if par_ind == m_id else ("father" if par_ind == f_id else ("mother" if guess_sex(nodes.get(par_ind, {}).get("name", "")) == "F" else "father"))
        for p1, p2, rt in ((child_db, par_db, par_role), (par_db, child_db, "child")):
            if p1 != p2 and not conn.execute("SELECT 1 FROM relations WHERE tree_id=? AND person_id=? AND related_id=? AND relation_type=?", (tree_id, p1, p2, rt)).fetchone():
                conn.execute("INSERT INTO relations (tree_id, person_id, related_id, relation_type) VALUES (?, ?, ?, ?)", (tree_id, p1, p2, rt))
                added_links += 1

    return added_people, added_links


def push_complete_ib_trace(trace_key: str, password: str) -> bool:
    """Push an E2E-encrypted complete_ib_trace op into Firebase Cloud Vault."""
    import sync_cloud_to_db as s
    vault_id = hashlib.sha256(f"saga-vault-v1:{password}".encode("utf-8")).hexdigest()
    token = s.get_firebase_access_token()
    salt = os.urandom(16)
    iv = os.urandom(12)
    kdf = PBKDF2HMAC(algorithm=hashes.SHA256(), length=32, salt=salt, iterations=100000)
    aes = AESGCM(kdf.derive(password.encode("utf-8")))
    payload = {
        "op": "complete_ib_trace",
        "trace_key": trace_key,
        "completed_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    }
    ct = aes.encrypt(iv, json.dumps(payload, ensure_ascii=False).encode("utf-8"), None)
    doc = {
        "fields": {
            "ts": {"integerValue": str(int(time.time() * 1000))},
            "salt": {"stringValue": base64.b64encode(salt).decode()},
            "iv": {"stringValue": base64.b64encode(iv).decode()},
            "ct": {"stringValue": base64.b64encode(ct).decode()},
        }
    }
    url = f"https://firestore.googleapis.com/v1/projects/{s.PROJECT_ID}/databases/(default)/documents/vaults/{vault_id}/ops"
    req = urllib.request.Request(
        url,
        data=json.dumps(doc).encode("utf-8"),
        headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=15) as resp:
        return resp.status in (200, 201)


def trace_pair(
    sessions: dict[str, IBAccountSession],
    label_a: str,
    label_b: str,
    ind_a: str | None = None,
    ind_b: str | None = None,
    year_a: str = "",
    year_b: str = "",
    max_gen: int = 8,
) -> dict | None:
    t_start = time.time()

    def resolve_ind(label: str, existing_ind: str | None, yr: str) -> tuple[str | None, IBAccountSession | None, str]:
        if existing_ind:
            # Verify which session can see this indId's tree
            for sess in sessions.values():
                try:
                    tv = sess.fetch_tree_vertical(existing_ind)
                    if tv["parents"].get(existing_ind, (None, None)) != (None, None) or len(tv["nodes"]) > 1:
                        return existing_ind, sess, tv["root"]["name"]
                except Exception:
                    pass
            return existing_ind, next(iter(sessions.values())), label
        for sess in sessions.values():
            found_id, found_nm = sess.search_person(label, yr)
            if found_id:
                tv = sess.fetch_tree_vertical(found_id)
                if tv["parents"].get(found_id, (None, None)) != (None, None) or len(tv["nodes"]) > 1:
                    return found_id, sess, found_nm or tv["root"]["name"]
        return None, None, label

    ia, sess_a, name_a = resolve_ind(label_a, ind_a, year_a)
    ib, sess_b, name_b = resolve_ind(label_b, ind_b, year_b)

    if not ia or not sess_a:
        print(f"❌ Gat ekki fundið eða opnað Framætt fyrir A: {label_a} (kannski lifandi óskyldur báðum aðgöngum?)")
        return None
    if not ib or not sess_b:
        print(f"❌ Gat ekki fundið eða opnað Framætt fyrir B: {label_b} (kannski lifandi óskyldur báðum aðgöngum?)")
        return None

    print(f"🔎 Rek {name_a} (indId={ia}, via {sess_a.label}) ↔ {name_b} (indId={ib}, via {sess_b.label}) allt að {max_gen} kynslóðir...")

    same_session = (sess_a.label == sess_b.label)
    # Expand 4 generations first (fast!), then step up to max_gen if needed
    for step_gen in ([4, max_gen] if max_gen > 4 else [max_gen]):
        nodes_a, par_a = expand_ancestors_up_to(sess_a, ia, max_gen=step_gen)
        nodes_b, par_b = expand_ancestors_up_to(sess_b, ib, max_gen=step_gen)
        lcas = find_minimal_lcas(ia, ib, nodes_a, nodes_b, par_a, par_b, max_gen=step_gen, same_session=same_session)
        if lcas:
            all_nodes = {**nodes_b, **nodes_a}
            elapsed = time.time() - t_start
            primary = lcas[0]
            headline = describe_icelandic_kinship(primary["d_a"], primary["d_b"], len(lcas))
            print(f"\n✅ NIÐURSTAÐA ({elapsed:.1f}s): {headline}")
            print(f"   Fann {len(lcas)} sameiginlega(n) forföður/forfeður:")
            for idx, lca in enumerate(lcas[:4], 1):
                anc = nodes_a.get(lca["lca_id"], {})
                print(f"\n   🏛️  Forfaðir #{idx}: {anc.get('name')} ({anc.get('birth_year') or '?'}–{anc.get('death_year') or '?'}) ({lca['d_a']} ↔ {lca['d_b']} liðir)")
                print("      Leið A: " + " → ".join(f"{nodes_a.get(x, {}).get('name', x)} ({nodes_a.get(x, {}).get('birth_year') or '?'})" for x in reversed(lca["path_a"])))
                print("      Leið B: " + " → ".join(f"{nodes_b.get(x, {}).get('name', x)} ({nodes_b.get(x, {}).get('birth_year') or '?'})" for x in reversed(lca["path_b"])))
            return {
                "ind_a": ia, "ind_b": ib, "name_a": name_a, "name_b": name_b,
                "headline": headline, "lcas": lcas, "nodes": all_nodes,
                "nodes_a": nodes_a, "nodes_b": nodes_b,
                "par_a": par_a, "par_b": par_b,
            }

    print(f"⚠️ Enginn sameiginlegur forfaðir fannst innan {max_gen} kynslóða ({time.time() - t_start:.1f}s).")
    return None


def main():
    ap = argparse.ArgumentParser(description="Automated Íslendingabók Framætt intersection tracer for Saga (p50).")
    ap.add_argument("--from-cloud", action="store_true", help="Process pending request_ib_trace ops from Firebase Cloud Vault")
    ap.add_argument("--a", help="Person A name (and optional birth year)")
    ap.add_argument("--b", help="Person B name (and optional birth year)")
    ap.add_argument("--ind-a", help="Direct Íslendingabók indId for Person A")
    ap.add_argument("--ind-b", help="Direct Íslendingabók indId for Person B")
    ap.add_argument("--max-gen", type=int, default=8, help="Max ancestor generations to expand (default: 8)")
    ap.add_argument("--save", action="store_true", help="Merge connecting ancestors into ancestry.db and rebuild docs/static_data.enc")
    args = ap.parse_args()

    if not args.from_cloud and not ((args.a or args.ind_a) and (args.b or args.ind_b)):
        args.from_cloud = True

    tasks = []
    if args.from_cloud:
        import sync_cloud_to_db as s
        vault_id = hashlib.sha256(f"saga-vault-v1:{s.DEFAULT_PASSWORD}".encode("utf-8")).hexdigest()
        token = s.get_firebase_access_token()
        raw_ops = s.fs_list_docs(token, f"vaults/{vault_id}/ops")
        raw_ops.sort(key=lambda d: d.get("ts", 0))
        pending: dict[str, dict] = {}
        key_cache: dict = {}
        for d in raw_ops:
            op = s.decrypt_doc(d, s.DEFAULT_PASSWORD, key_cache)
            if not op:
                continue
            if op.get("op") == "request_ib_trace" and op.get("trace_key"):
                pending[op["trace_key"]] = op
            elif op.get("op") == "complete_ib_trace" and op.get("trace_key"):
                pending.pop(op["trace_key"], None)
        if not pending:
            print("🇮🇸 Engar óafgreiddar Íslendingabókar-rakningarbeiðnir í skýinu.")
            return
        for tk, item in pending.items():
            tasks.append({
                "trace_key": tk,
                "label_a": item.get("person_a_name", ""),
                "label_b": item.get("person_b_name", ""),
                "year_a": item.get("person_a_year", ""),
                "year_b": item.get("person_b_year", ""),
                "db_id_a": item.get("person_a_id"),
                "db_id_b": item.get("person_b_id"),
                "tree_a": item.get("person_a_tree") or "sigurjon",
                "tree_b": item.get("person_b_tree") or "loa",
            })
    else:
        tasks.append({
            "trace_key": None,
            "label_a": args.a or f"indId:{args.ind_a}",
            "label_b": args.b or f"indId:{args.ind_b}",
            "ind_a": args.ind_a,
            "ind_b": args.ind_b,
            "year_a": extract_year(args.a or ""),
            "year_b": extract_year(args.b or ""),
            "db_id_a": None,
            "db_id_b": None,
            "tree_a": "sigurjon",
            "tree_b": "loa",
        })

    # Log in to available Íslendingabók accounts (sigurjon + loa) inside Playwright context
    any_saved = False
    with sync_playwright() as pw:
        sessions: dict[str, IBAccountSession] = {}
        for label, u_env, p_env in [
            ("sigurjon", os.environ.get("ISLENDINGABOK_USER_SIGURJON") or os.environ.get("ISLENDINGABOK_USER"), os.environ.get("ISLENDINGABOK_PASS_SIGURJON") or os.environ.get("ISLENDINGABOK_PASS")),
            ("loa", os.environ.get("ISLENDINGABOK_USER_LOA"), os.environ.get("ISLENDINGABOK_PASS_LOA")),
        ]:
            if u_env and p_env:
                sess = IBAccountSession(pw, label, u_env, p_env)
                if sess.login():
                    sessions[label] = sess
                    print(f"🔐 Innskráð(ur) á Íslendingabók ({label})")

        if not sessions:
            print("❌ Engir Íslendingabókar-aðgangar fundust í .env.")
            sys.exit(1)

        try:
            for t in tasks:
                ind_a = t.get("ind_a")
                ind_b = t.get("ind_b")
                if not ind_a and t.get("db_id_a"):
                    m = re.match(r"^I_IB_(?:sigurjon|loa)_(\d+)$", str(t["db_id_a"]))
                    if m:
                        ind_a = m.group(1)
                if not ind_b and t.get("db_id_b"):
                    m = re.match(r"^I_IB_(?:sigurjon|loa)_(\d+)$", str(t["db_id_b"]))
                    if m:
                        ind_b = m.group(1)

                res = trace_pair(
                    sessions,
                    t["label_a"], t["label_b"],
                    ind_a=ind_a, ind_b=ind_b,
                    year_a=t.get("year_a", ""), year_b=t.get("year_b", ""),
                    max_gen=args.max_gen,
                )
                if res and args.save:
                    conn = sqlite3.connect(str(DB_PATH))
                    p_add, l_add = 0, 0
                    for lca in res["lcas"][:2]:
                        pa, la = merge_path_into_db(conn, t["tree_a"], lca["path_a"], res["nodes_a"], res["par_a"], anchor_db_id=t.get("db_id_a"))
                        pb, lb = merge_path_into_db(conn, t["tree_b"], lca["path_b"], res["nodes_b"], res["par_b"], anchor_db_id=t.get("db_id_b"))
                        p_add += pa + pb
                        l_add += la + lb
                    conn.commit()
                    conn.close()
                    print(f"💾 Vistað í ancestry.db: +{p_add} einstaklingar, +{l_add} tengsl.")
                    any_saved = True
                    if t.get("trace_key"):
                        import sync_cloud_to_db as s
                        push_complete_ib_trace(t["trace_key"], s.DEFAULT_PASSWORD)
                        print(f"☁️ Merkt lokið í skýinu: {t['trace_key']}")
        finally:
            for sess in sessions.values():
                sess.close()

    if any_saved:
        print("🔒 Endurbyggi dulkóðaðan pakka (docs/static_data.enc)...")
        subprocess.run([sys.executable, str(ROOT / "build_encrypted_bundle.py")], check=True)


if __name__ == "__main__":
    main()
