#!/usr/bin/env python3
"""Batch CLI wrapper for HarfBuzz shaping when HTTP worker is not running.

Reads JSON array (or {"items": [...]}) from stdin and prints {"runs": [...]} to stdout.
"""

from __future__ import annotations

import json
import sys

from harfbuzz_shaper import shape_batch


def main() -> int:
    raw = sys.stdin.read()
    if not raw.strip():
        print(json.dumps({"runs": []}))
        return 0
    payload = json.loads(raw)
    items = payload.get("items", []) if isinstance(payload, dict) else payload
    runs = shape_batch(items)
    sys.stdout.write(json.dumps({"runs": runs}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
