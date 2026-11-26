#!/bin/bash
set -euo pipefail
repo=/home/prejobro/repositories/demoradarprejob
dest=/home/prejobro/public_html
archive="$repo/releases/ACP_PREJOB_V6_11_cu_RADAR_R1_1.zip"
work=$(/bin/mktemp -d)
trap '/bin/rm -rf "$work"' EXIT
printf '%s  %s\n' '001eee947d725a39d9c9b19134a937447467931afbfb73fb749dee6bc2b7753e' "$archive" | sha256sum -c -
unzip -q "$archive" -d "$work"
for file in ACP_PREJOB_V6_11.html PREJOB_Model_Pedagogic.html RADAR_PREJOB_R1_1.html; do
  test -s "$work/$file"
done
for file in ACP_PREJOB_V6_11.html PREJOB_Model_Pedagogic.html RADAR_PREJOB_R1_1.html; do
  install -m 0644 "$work/$file" "$dest/$file"
done
install -m 0644 "$work/ACP_PREJOB_V6_11.html" "$dest/index.html"
