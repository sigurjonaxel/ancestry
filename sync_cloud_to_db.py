#!/usr/bin/env python3
"""
Pull all end-to-end encrypted edits & phone avatars from Saga Cloud Firestore
(project: saga-ancestry-2026) and merge them into local ancestry.db, then
optionally rebuild docs/static_data.enc.

Uses the Firebase CLI cached OAuth refresh token (~/.config/configstore/firebase-tools.json)
or a Google Cloud access token, plus the family password (SAGA_AUTH_PASSWORD) to decrypt.

Usage:
  .venv/bin/python sync_cloud_to_db.py [--rebuild]
"""
import base64
import hashlib
import json
import os
import sqlite3
import subprocess
import sys
import urllib.request
from pathlib import Path
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC
from cryptography.hazmat.primitives import hashes

ROOT = Path(__file__).resolve().parent
DB_PATH = ROOT / "ancestry.db"
CACHE_DIR = ROOT / "docs" / "images" / "cache"
PROJECT_ID = "saga-ancestry-2026"
DEFAULT_PASSWORD = os.environ.get("SAGA_AUTH_PASSWORD", "Saga2026")


def get_firebase_access_token() -> str:
    # Read from firebase-tools CLI login configstore (refreshed via firebase CLI if needed)
    cfg_path = Path.home() / ".config" / "configstore" / "firebase-tools.json"
    if not cfg_path.exists():
        raise RuntimeError("Firebase CLI login not found. Run: npx -y firebase-tools@latest login")
    cfg = json.loads(cfg_path.read_text(encoding="utf-8"))
    tokens = cfg.get("tokens") or {}
    access_token = tokens.get("access_token")
    expires_at = tokens.get("expires_at", 0)
    import time
    if not access_token or time.time() * 1000 > (expires_at - 60000):
        # Trigger lightweight firebase CLI command to refresh token
        env = os.environ.copy()
        env["PATH"] = f"{Path.home()}/.local/node/bin:{Path.home()}/.local/bin:{env.get('PATH', '')}"
        subprocess.run(
            ["npx", "-y", "firebase-tools@latest", "projects:list", "--non-interactive"],
            env=env,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            check=False,
        )
        cfg = json.loads(cfg_path.read_text(encoding="utf-8"))
        access_token = (cfg.get("tokens") or {}).get("access_token")
    if not access_token:
        raise RuntimeError("Could not obtain Firebase OAuth access token.")
    return access_token


def fs_list_docs(token: str, collection_path: str) -> list[dict]:
    url = f"https://firestore.googleapis.com/v1/projects/{PROJECT_ID}/databases/(default)/documents/{collection_path}?pageSize=300"
    docs = []
    while url:
        req = urllib.request.Request(url, headers={"Authorization": f"Bearer {token}"})
        with urllib.request.urlopen(req) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        for d in data.get("documents", []):
            fields = d.get("fields", {})
            flat = {}
            for k, v in fields.items():
                if "stringValue" in v:
                    flat[k] = v["stringValue"]
                elif "integerValue" in v:
                    flat[k] = int(v["integerValue"])
            docs.append(flat)
        next_tok = data.get("nextPageToken")
        if next_tok:
            base = url.split("&pageToken=")[0]
            url = f"{base}&pageToken={next_tok}"
        else:
            url = None
    return docs


def decrypt_doc(doc_data: dict, password: str, key_cache: dict) -> dict | None:
    salt_b64 = doc_data.get("salt")
    iv_b64 = doc_data.get("iv")
    ct_b64 = doc_data.get("ct")
    if not (salt_b64 and iv_b64 and ct_b64):
        return None
    if salt_b64 not in key_cache:
        salt = base64.b64decode(salt_b64)
        kdf = PBKDF2HMAC(algorithm=hashes.SHA256(), length=32, salt=salt, iterations=100000)
        key_cache[salt_b64] = AESGCM(kdf.derive(password.encode("utf-8")))
    aes = key_cache[salt_b64]
    pt = aes.decrypt(base64.b64decode(iv_b64), base64.b64decode(ct_b64), None)
    return json.loads(pt.decode("utf-8"))


def save_data_url_image(person_id: str, data_url: str) -> str:
    if not data_url.startswith("data:image/"):
        return data_url
    header, b64 = data_url.split(",", 1)
    ext = "png" if "png" in header else ("webp" if "webp" in header else "jpg")
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    safe_id = "".join(ch if ch.isalnum() or ch in ("_", "-") else "_" for ch in person_id)
    filename = f"{safe_id}_cloud_avatar.{ext}"
    raw = base64.b64decode(b64)
    (CACHE_DIR / filename).write_bytes(raw)
    root_cache = ROOT / "images" / "cache"
    root_cache.mkdir(parents=True, exist_ok=True)
    (root_cache / filename).write_bytes(raw)
    return f"images/cache/{filename}"


def sync_cloud_to_db(password: str = DEFAULT_PASSWORD, rebuild: bool = False, queue_only: bool = False) -> None:
    vault_id = hashlib.sha256(f"saga-vault-v1:{password}".encode("utf-8")).hexdigest()
    token = get_firebase_access_token()
    key_cache: dict = {}

    raw_ops = fs_list_docs(token, f"vaults/{vault_id}/ops")
    raw_ops.sort(key=lambda d: d.get("ts", 0))

    pending_queue: dict[str, dict] = {}
    pending_ib_traces: dict[str, dict] = {}
    decrypted_ops: list[dict] = []
    for d in raw_ops:
        op = decrypt_doc(d, password, key_cache)
        if not op:
            continue
        decrypted_ops.append(op)
        kind = op.get("op")
        if kind == "request_ai_research" and op.get("person_id"):
            pending_queue[op["person_id"]] = op
        elif kind == "complete_ai_research" and op.get("person_id"):
            pending_queue.pop(op["person_id"], None)
        elif kind == "request_ib_trace" and op.get("trace_key"):
            pending_ib_traces[op["trace_key"]] = op
        elif kind == "complete_ib_trace" and op.get("trace_key"):
            pending_ib_traces.pop(op["trace_key"], None)

    if queue_only:
        if not pending_queue:
            print("📋 Engar óafgreiddar AI rannsóknarbeiðnir í skýinu.")
        else:
            print(f"📋 {len(pending_queue)} óafgreidd(ar) AI rannsóknarbeiðni(r) í skýinu:")
            for pid, item in pending_queue.items():
                print(f"  - [{item.get('tree_id', 'sigurjon')}] {item.get('name', pid)} (f. {item.get('birth_year') or '?'}) | ID: {pid} | Óskað: {item.get('requested_at', '')}")
        if not pending_ib_traces:
            print("🇮🇸 Engar óafgreiddar Íslendingabókar-rakningarbeiðnir í skýinu.")
        else:
            print(f"🇮🇸 {len(pending_ib_traces)} óafgreidd(ar) Íslendingabókar-rakning(ar) í skýinu:")
            for tk, item in pending_ib_traces.items():
                print(
                    f"  - {item.get('person_a_name')} ({item.get('person_a_year') or '?'}, {item.get('person_a_tree')}) ↔ "
                    f"{item.get('person_b_name')} ({item.get('person_b_year') or '?'}, {item.get('person_b_tree')}) | Key: {tk}"
                )
        return

    raw_avatars = fs_list_docs(token, f"vaults/{vault_id}/avatars")

    conn = sqlite3.connect(str(DB_PATH))
    conn.row_factory = sqlite3.Row
    c = conn.cursor()

    c.execute(
        """
        CREATE TABLE IF NOT EXISTS ai_research_queue (
            person_id TEXT PRIMARY KEY,
            tree_id TEXT,
            name TEXT,
            birth_year TEXT,
            requested_at TEXT,
            status TEXT DEFAULT 'pending'
        )
        """
    )

    applied_ops = 0
    for op in decrypted_ops:
        kind = op.get("op")
        if kind == "create_person":
            p = op.get("person") or {}
            if p.get("id"):
                c.execute(
                    """
                    INSERT OR REPLACE INTO people (
                        id, tree_id, name, given_names, surname, sex,
                        birth_date, birth_year, birth_place,
                        death_date, death_year, death_place,
                        avatar_url, avatar_verified, descendant_count, notes, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
                    """,
                    (
                        p["id"], p.get("tree_id") or "sigurjon", p.get("name") or "",
                        p.get("given_names") or "", p.get("surname") or "", p.get("sex") or "",
                        p.get("birth_date") or "", p.get("birth_year") or "", p.get("birth_place") or "",
                        p.get("death_date") or "", p.get("death_year") or "", p.get("death_place") or "",
                        p.get("avatar_url"), p.get("avatar_verified") or 0,
                        p.get("descendant_count"), p.get("notes") or "",
                    ),
                )
                applied_ops += 1
        elif kind == "update_person":
            pid = op.get("id")
            patch = op.get("patch") or {}
            allowed = [
                "name", "given_names", "surname", "sex",
                "birth_date", "birth_year", "birth_place",
                "death_date", "death_year", "death_place",
                "descendant_count", "notes",
            ]
            sets, vals = [], []
            for f in allowed:
                if f in patch:
                    sets.append(f"{f} = ?")
                    vals.append(patch[f])
            if pid and sets:
                sets.append("updated_at = CURRENT_TIMESTAMP")
                vals.append(pid)
                c.execute(f"UPDATE people SET {', '.join(sets)} WHERE id = ?", vals)
                applied_ops += 1
        elif kind == "delete_person":
            pid = op.get("id")
            if pid:
                c.execute("DELETE FROM relations WHERE person_id = ? OR related_id = ?", (pid, pid))
                c.execute("DELETE FROM sources WHERE person_id = ?", (pid,))
                c.execute("DELETE FROM people WHERE id = ?", (pid,))
                applied_ops += 1
        elif kind == "add_relation":
            if op.get("new_person"):
                p = op["new_person"]
                c.execute(
                    """
                    INSERT OR IGNORE INTO people (
                        id, tree_id, name, given_names, surname, sex,
                        birth_date, birth_year, birth_place,
                        death_date, death_year, death_place, notes
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        p["id"], p.get("tree_id") or "sigurjon", p.get("name") or "",
                        p.get("given_names") or "", p.get("surname") or "", p.get("sex") or "",
                        p.get("birth_date") or "", p.get("birth_year") or "", p.get("birth_place") or "",
                        p.get("death_date") or "", p.get("death_year") or "", p.get("death_place") or "",
                        p.get("notes") or "",
                    ),
                )
            for rr in op.get("removed_pairs") or []:
                c.execute(
                    "DELETE FROM relations WHERE person_id = ? AND related_id = ? AND relation_type = ?",
                    (rr["person_id"], rr["related_id"], rr["relation_type"]),
                )
            for pr in op.get("pairs") or []:
                c.execute(
                    "INSERT OR IGNORE INTO relations (tree_id, person_id, related_id, relation_type) VALUES (?, ?, ?, ?)",
                    (pr.get("tree_id") or "sigurjon", pr["person_id"], pr["related_id"], pr["relation_type"]),
                )
            applied_ops += 1
        elif kind == "remove_relation":
            for rr in op.get("pairs") or []:
                c.execute(
                    "DELETE FROM relations WHERE person_id = ? AND related_id = ? AND relation_type = ?",
                    (rr["person_id"], rr["related_id"], rr["relation_type"]),
                )
            applied_ops += 1
        elif kind == "add_source":
            src = op.get("source") or {}
            if src.get("person_id") and src.get("title"):
                ex = c.execute(
                    "SELECT 1 FROM sources WHERE person_id = ? AND title = ?",
                    (src["person_id"], src["title"]),
                ).fetchone()
                if not ex:
                    c.execute(
                        "INSERT INTO sources (person_id, title, snippet, link) VALUES (?, ?, ?, ?)",
                        (src["person_id"], src["title"], src.get("snippet", ""), src.get("link")),
                    )
                applied_ops += 1
        elif kind == "update_source":
            sid = op.get("source_id")
            if sid:
                c.execute(
                    "UPDATE sources SET title = ?, snippet = ?, link = ? WHERE id = ?",
                    (op.get("title", ""), op.get("snippet", ""), op.get("link"), sid),
                )
                applied_ops += 1
        elif kind == "delete_source":
            sid = op.get("source_id")
            if sid:
                c.execute("DELETE FROM sources WHERE id = ?", (sid,))
                applied_ops += 1
        elif kind == "request_ai_research":
            pid = op.get("person_id")
            if pid:
                c.execute(
                    """
                    INSERT OR REPLACE INTO ai_research_queue (person_id, tree_id, name, birth_year, requested_at, status)
                    VALUES (?, ?, ?, ?, ?, 'pending')
                    """,
                    (pid, op.get("tree_id") or "sigurjon", op.get("name") or "", op.get("birth_year") or "", op.get("requested_at") or ""),
                )
                applied_ops += 1
        elif kind == "complete_ai_research":
            pid = op.get("person_id")
            if pid:
                c.execute("UPDATE ai_research_queue SET status = 'done' WHERE person_id = ?", (pid,))
                applied_ops += 1

    applied_avatars = 0
    for d in raw_avatars:
        av = decrypt_doc(d, password, key_cache)
        if not av or not av.get("person_id") or not av.get("avatar_url"):
            continue
        stored = save_data_url_image(av["person_id"], av["avatar_url"])
        c.execute(
            "UPDATE people SET avatar_url = ?, avatar_verified = 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
            (stored, av["person_id"]),
        )
        applied_avatars += 1

    conn.commit()
    conn.close()
    print(f"☁️ Synced from Saga Cloud ({PROJECT_ID}): {applied_ops} ops, {applied_avatars} avatars merged into ancestry.db.")
    if pending_queue:
        print(f"📋 Óafgreiddar AI rannsóknarbeiðnir ({len(pending_queue)}):")
        for pid, item in pending_queue.items():
            print(f"  - [{item.get('tree_id', 'sigurjon')}] {item.get('name', pid)} (f. {item.get('birth_year') or '?'}) | ID: {pid}")

    if rebuild:
        from build_encrypted_bundle import build_and_encrypt
        build_and_encrypt(password)


if __name__ == "__main__":
    do_rebuild = "--rebuild" in sys.argv
    do_queue = "--queue" in sys.argv
    sync_cloud_to_db(rebuild=do_rebuild, queue_only=do_queue)
