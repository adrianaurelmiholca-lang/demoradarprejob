#!/usr/bin/env python3
"""Check the two production HTML artifacts before promoting main."""
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
RELEASES = {
    "ACP_SITE_FINAL.html": "ACP",
    "RADAR_PREJOB_FINAL.html": "RADAR PREJOB",
}
errors = []
for name, title in RELEASES.items():
    path = ROOT / "releases" / name
    try:
        text = path.read_text(encoding="utf-8-sig")
    except (OSError, UnicodeError) as exc:
        errors.append(f"{name}: {exc}")
        continue
    lower = text.lower()
    upper = text.upper()
    checks = [
        (len(text) >= 10000, "release unexpectedly small"),
        (re.search(r"<!doctype\s+html", text, re.I), "missing HTML doctype"),
        (re.search(r"<html(?:\s|>)", text, re.I) and re.search(r"</html\s*>", text, re.I), "missing HTML root"),
        (re.search(r"<body(?:\s|>)", text, re.I) and re.search(r"</body\s*>", text, re.I), "missing body"),
        (re.search(r"<title[^>]*>[^<]*" + re.escape(title), text, re.I), "wrong page title"),
        ("contact@prejob.ro" in lower, "missing official contact"),
        ("acprejob@gmail.com" not in lower, "obsolete contact"),
        (all(word in upper for word in ("CARIERĂ", "STUDENT", "PĂRINTE")), "strategic modules missing"),
    ]
    failed = [reason for ok, reason in checks if not ok]
    errors.extend(f"{name}: {reason}" for reason in failed)
    if not failed:
        print(f"PASS {name}")
if errors:
    for error in errors:
        print(f"FAIL {error}", file=sys.stderr)
    sys.exit(1)
print("PREJOB_RELEASE_VALIDATION_OK")
