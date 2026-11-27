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
# Keep the approved source intact; adjust only the published navigation.
grep -Fq 'href="RADAR_PREJOB_R1_1.html"' "$work/PREJOB_Model_Pedagogic.html"
sed 's|href="RADAR_PREJOB_R1_1.html"|href="/radar/"|' "$work/PREJOB_Model_Pedagogic.html" > "$work/model-public.html"
mkdir -p "$dest/radar"
install -m 0644 "$work/RADAR_PREJOB_R1_1.html" "$dest/radar/index.html"
install -m 0644 "$work/ACP_PREJOB_V6_11.html" "$dest/ACP_PREJOB_V6_11.html"
install -m 0644 "$work/ACP_PREJOB_V6_11.html" "$dest/index.html"
install -m 0644 "$work/model-public.html" "$dest/PREJOB_Model_Pedagogic.html"
# Compatibility for existing shortcuts: serve the same current release.
install -m 0644 "$work/RADAR_PREJOB_R1_1.html" "$dest/RADAR_PREJOB_R1_1.html"
