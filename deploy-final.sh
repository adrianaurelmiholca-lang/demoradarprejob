#!/bin/bash
set -euo pipefail
repo=/home/prejobro/repositories/demoradarprejob
dest=/home/prejobro/public_html
for f in ACP_SITE_FINAL.html RADAR_PREJOB_FINAL.html; do
  test -s "$repo/releases/$f"
  grep -Fq 'contact@prejob.ro' "$repo/releases/$f"
  if grep -Fiq 'acprejob@gmail.com' "$repo/releases/$f"; then exit 1; fi
done
backup=$(/bin/mktemp -d /home/prejobro/prejob-backup.XXXXXX)
/bin/cp -p "$dest/index.html" "$backup/ACP_SITE_FINAL.html"
/bin/cp -p "$dest/radar/index.html" "$backup/RADAR_PREJOB_FINAL.html"
/usr/bin/install -m 0644 "$repo/releases/ACP_SITE_FINAL.html" "$dest/index.html"
/usr/bin/install -m 0644 "$repo/releases/RADAR_PREJOB_FINAL.html" "$dest/radar/index.html"
