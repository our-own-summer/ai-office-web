#!/usr/bin/env python3
"""메타 뮤즈용 AI 비서실 릴레이 헬퍼 (키는 환경변수 RELAY_SHARED_KEY에서만 읽음)."""
from __future__ import annotations

import json
import os
import sys
import urllib.error
import urllib.request


def _base() -> str:
    url = os.environ.get("RELAY_BASE_URL", "").strip().rstrip("/")
    if not url:
        raise SystemExit("RELAY_BASE_URL 환경변수가 필요합니다.")
    return url


def _key() -> str:
    key = os.environ.get("RELAY_SHARED_KEY", "").strip()
    if not key:
        raise SystemExit("RELAY_SHARED_KEY 환경변수가 필요합니다.")
    return key


def _req(method: str, path: str, payload: dict | None = None) -> dict:
    data = json.dumps(payload, ensure_ascii=False).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(
        f"{_base()}{path}",
        data=data,
        method=method,
        headers={
            "X-API-Key": _key(),
            "Content-Type": "application/json",
            "Accept": "application/json",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="replace")
        raise SystemExit(f"HTTP {exc.code}: {body}") from exc


def main() -> None:
    if len(sys.argv) < 2:
        print("사용법: muse_relay.py [signal|pending|feed|reply <id> <text>]")
        raise SystemExit(1)
    cmd = sys.argv[1]
    if cmd == "signal":
        print(json.dumps(_req("GET", "/api/muse-chat/signal"), ensure_ascii=False))
    elif cmd == "pending":
        print(json.dumps(_req("GET", "/api/muse-chat/pending"), ensure_ascii=False))
    elif cmd == "feed":
        print(json.dumps(_req("GET", "/api/agent-chat/feed"), ensure_ascii=False))
    elif cmd == "reply" and len(sys.argv) >= 4:
        item_id = sys.argv[2]
        text = " ".join(sys.argv[3:])
        print(json.dumps(_req("POST", "/api/muse-chat/reply", {"id": item_id, "reply": text}), ensure_ascii=False))
    else:
        raise SystemExit("알 수 없는 명령입니다.")


if __name__ == "__main__":
    main()
