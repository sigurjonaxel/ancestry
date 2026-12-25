#!/usr/bin/env python3
"""
Check pending (and optionally apply approved) family suggestions stored in the
end-to-end encrypted Firestore vault (saga-ancestry-2026) — $0.00 cost.

Usage:
  .venv/bin/python3 check_pending_suggestions.py
  .venv/bin/python3 check_pending_suggestions.py --json
"""
from __future__ import annotations

import base64
import hashlib
import json
import os
import sys
import urllib.request
from pathlib import Path

from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC

PROJECT_ID = "saga-ancestry-2026"
API_KEY = os.environ.get("SAGA_FIREBASE_API_KEY", "AIzaSyAKSwdXFiBbAJnV9dBDgKfyw-iqQv0lzno")
PASSWORD = os.environ.get("SAGA_AUTH_PASSWORD", "Saga2026")


def anonymous_sign_in() -> str:
    url = f"https://identitytoolkit.googleapis.com/v1/accounts:signUp?key={API_KEY}"
    req = urllib.request.Request(
        url,
        data=json.dumps({"returnSecureToken": True}).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=15) as resp:
        return json.loads(resp.read().decode("utf-8"))["idToken"]


def derive_key(password: str, salt_b64: str) -> bytes:
    salt = base64.b64decode(salt_b64)
    kdf = PBKDF2HMAC(algorithm=hashes.SHA256(), length=32, salt=salt, iterations=100000)
    return kdf.derive(password.encode("utf-8"))


def decrypt_envelope(fields: dict, password: str) -> dict | None:
    try:
        salt_b64 = fields["salt"]["stringValue"]
        iv_b64 = fields["iv"]["stringValue"]
        ct_b64 = fields["ct"]["stringValue"]
        key = derive_key(password, salt_b64)
        pt = AESGCM(key).decrypt(base64.b64decode(iv_b64), base64.b64decode(ct_b64), None)
        return json.loads(pt.decode("utf-8"))
    except Exception:
        return None


def fetch_ops(id_token: str, vault_id: str) -> list[dict]:
    url = f"https://firestore.googleapis.com/v1/projects/{PROJECT_ID}/databases/(default)/documents/vaults/{vault_id}/ops?pageSize=300"
    req = urllib.request.Request(url, headers={"Authorization": f"Bearer {id_token}"})
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        if e.code == 404:
            return []
        raise
    ops = []
    for doc in payload.get("documents", []):
        dec = decrypt_envelope(doc.get("fields", {}), PASSWORD)
        if dec:
            ops.append(dec)
    return ops


def main() -> int:
    as_json = "--json" in sys.argv
    vault_id = hashlib.sha256(f"saga-vault-v1:{PASSWORD}".encode("utf-8")).hexdigest()
    id_token = anonymous_sign_in()
    ops = fetch_ops(id_token, vault_id)

    pending: dict[str, dict] = {}
    resolved: dict[str, dict] = {}
    for op in ops:
        t = op.get("op")
        sid = op.get("suggestion_id")
        if t == "family_suggestion" and sid:
            pending[sid] = op
        elif t == "resolve_family_suggestion" and sid:
            resolved[sid] = op

    still_pending = [v for k, v in pending.items() if k not in resolved]
    still_pending.sort(key=lambda x: x.get("created_at", ""), reverse=True)

    if as_json:
        print(json.dumps({"pending": still_pending, "total_ops": len(ops), "resolved": len(resolved)}, ensure_ascii=False, indent=2))
        return 0

    print(f"Saga Cloud ops checked: {len(ops)} | Resolved: {len(resolved)} | Pending suggestions: {len(still_pending)}")
    if not still_pending:
        print("  ✓ Engar óafgreiddar tillögur í biðröð.")
        return 0

    for idx, s in enumerate(still_pending, 1):
        print(f"\n{idx}. [{s.get('kind')}] {s.get('person_name')} ({s.get('person_id')})")
        print(f"   Frá: {s.get('submitted_by')} | {str(s.get('created_at', ''))[:16]}")
        if s.get("title"):
            print(f"   Titill: {s['title']}")
        if s.get("text"):
            print(f"   Texti: {s['text']}")
        if s.get("url"):
            print(f"   Slóð: {s['url']}")
        if s.get("photo_data"):
            print(f"   Mynd: data URL ({len(s['photo_data'])} bytes)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
