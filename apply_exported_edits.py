#!/usr/bin/env python3
"""
Merge exported Saga browser edits (saga_edits_YYYY-MM-DD.json) into ancestry.db
and rebuild docs/static_data.enc.

Usage:
  .venv/bin/python apply_exported_edits.py path/to/saga_edits_2026-12-19.json
"""
import base64
import json
import os
import sqlite3
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DB_PATH = ROOT / "ancestry.db"
CACHE_DIR = ROOT / "docs" / "images" / "cache"


def save_data_url_image(person_id: str, data_url: str) -> str:
    if not data_url.startswith("data:image/"):
        return data_url
    header, b64 = data_url.split(",", 1)
    ext = "jpg"
    if "png" in header:
        ext = "png"
    elif "webp" in header:
        ext = "webp"
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    safe_id = "".join(ch if ch.isalnum() or ch in ("_", "-") else "_" for ch in person_id)
    filename = f"{safe_id}_manual_avatar.{ext}"
    raw = base64.b64decode(b64)
    (CACHE_DIR / filename).write_bytes(raw)
    root_cache = ROOT / "images" / "cache"
    root_cache.mkdir(parents=True, exist_ok=True)
    (root_cache / filename).write_bytes(raw)
    return f"images/cache/{filename}"


def apply_file(json_path: Path) -> None:
    payload = json.loads(json_path.read_text(encoding="utf-8"))
    edits = payload.get("edits") or {}
    avatar_overrides = payload.get("avatar_overrides") or {}

    conn = sqlite3.connect(str(DB_PATH))
    conn.row_factory = sqlite3.Row
    c = conn.cursor()

    created_count = 0
    for pid, p in (edits.get("created_people") or {}).items():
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
                pid,
                p.get("tree_id") or "sigurjon",
                p.get("name") or "",
                p.get("given_names") or "",
                p.get("surname") or "",
                p.get("sex") or "",
                p.get("birth_date") or "",
                p.get("birth_year") or "",
                p.get("birth_place") or "",
                p.get("death_date") or "",
                p.get("death_year") or "",
                p.get("death_place") or "",
                p.get("avatar_url"),
                p.get("avatar_verified") or 0,
                p.get("descendant_count"),
                p.get("notes") or "",
            ),
        )
        created_count += 1

    updated_count = 0
    for pid, patch in (edits.get("updated_people") or {}).items():
        fields = [
            "name", "given_names", "surname", "sex",
            "birth_date", "birth_year", "birth_place",
            "death_date", "death_year", "death_place",
            "descendant_count", "notes",
        ]
        sets = []
        vals = []
        for f in fields:
            if f in patch:
                sets.append(f"{f} = ?")
                vals.append(patch[f])
        if sets:
            sets.append("updated_at = CURRENT_TIMESTAMP")
            vals.append(pid)
            c.execute(f"UPDATE people SET {', '.join(sets)} WHERE id = ?", vals)
            updated_count += 1

    deleted_count = 0
    for pid in edits.get("deleted_people") or []:
        c.execute("DELETE FROM relations WHERE person_id = ? OR related_id = ?", (pid, pid))
        c.execute("DELETE FROM sources WHERE person_id = ?", (pid,))
        c.execute("DELETE FROM people WHERE id = ?", (pid,))
        deleted_count += 1

    rem_rel = 0
    for rr in edits.get("removed_relations") or []:
        if rr.get("relation_type"):
            c.execute(
                "DELETE FROM relations WHERE person_id = ? AND related_id = ? AND relation_type = ?",
                (rr["person_id"], rr["related_id"], rr["relation_type"]),
            )
        else:
            c.execute(
                "DELETE FROM relations WHERE person_id = ? AND related_id = ?",
                (rr["person_id"], rr["related_id"]),
            )
        rem_rel += 1

    add_rel = 0
    for ar in edits.get("added_relations") or []:
        c.execute(
            """
            INSERT OR IGNORE INTO relations (tree_id, person_id, related_id, relation_type)
            VALUES (?, ?, ?, ?)
            """,
            (ar.get("tree_id") or "sigurjon", ar["person_id"], ar["related_id"], ar["relation_type"]),
        )
        add_rel += 1

    for sid in edits.get("deleted_sources") or []:
        c.execute("DELETE FROM sources WHERE id = ?", (sid,))

    for sid, patch in (edits.get("updated_sources") or {}).items():
        c.execute(
            "UPDATE sources SET title = ?, snippet = ?, link = ? WHERE id = ?",
            (patch.get("title", ""), patch.get("snippet", ""), patch.get("link"), sid),
        )

    add_src = 0
    for src in edits.get("added_sources") or []:
        c.execute(
            "SELECT 1 FROM sources WHERE person_id = ? AND title = ?",
            (src["person_id"], src["title"]),
        )
        if not c.fetchone():
            c.execute(
                "INSERT INTO sources (person_id, title, snippet, link) VALUES (?, ?, ?, ?)",
                (src["person_id"], src["title"], src.get("snippet", ""), src.get("link")),
            )
            add_src += 1

    avatar_count = 0
    for pid, val in avatar_overrides.items():
        if not val:
            continue
        stored = save_data_url_image(pid, val) if isinstance(val, str) and val.startswith("data:image/") else val
        c.execute(
            "UPDATE people SET avatar_url = ?, avatar_verified = 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
            (stored, pid),
        )
        avatar_count += 1

    conn.commit()
    conn.close()
    print(
        f"✅ Merged into ancestry.db: +{created_count} people, ~{updated_count} updated, "
        f"-{deleted_count} deleted, +{add_rel}/-{rem_rel} relations, +{add_src} sources, {avatar_count} avatars."
    )

    from build_encrypted_bundle import build_and_encrypt
    build_and_encrypt()


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python apply_exported_edits.py <saga_edits.json>")
        sys.exit(1)
    apply_file(Path(sys.argv[1]))
