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
# Prepare the public pages before installing them.
sed \
  -e 's|<title>ACP — Asociația de Consultanță PREJOB \| V6.11</title>|<title>ACP — Asociația de Consultanță PREJOB</title>|' \
  -e 's|<div class="note">PREVIZUALIZARE V6.11 · DOCUMENT DE LUCRU · NEPUBLICAT</div>||' \
  -e 's|href="PREJOB_Model_Pedagogic.html"|href="/radar/"|' \
  -e 's|acprejob@gmail.com|contact@prejob.ro|g' \
  -e 's|</head>|<style>@media(max-width:600px){header nav{grid-template-columns:minmax(0,1fr) 74px;align-items:center;column-gap:12px;row-gap:8px}header .brand{width:100%;margin:0}header .institution-name{font-size:clamp(16px,4.4vw,20px);line-height:1.2}header .center-logo{margin:0}header .navlinks{justify-content:center;gap:4px 6px}header .navlinks a{margin:0;padding:8px 4px}}</style></head>|' \
  "$work/ACP_PREJOB_V6_11.html" > "$work/acp-public.html"

sed \
  -e 's|<title>RADAR PREJOB – R1.1 \| Previzualizare</title>|<title>RADAR PREJOB</title>|' \
  -e 's|<div class="preview-note">RADAR PREJOB · R1.1 · PREVIZUALIZARE DE LUCRU</div>||' \
  -e '/<div class="footer-divider"><\/div>/a\<div class="footer-note">Contact · <a href="mailto:contact@prejob.ro" style="color:inherit">contact@prejob.ro</a></div>' \
  "$work/RADAR_PREJOB_R1_1.html" > "$work/radar-public.html"

sed \
  -e 's|href="RADAR_PREJOB_R1_1.html"|href="/radar/"|' \
  -e 's|href="ACP_PREJOB_V6_11.html#radar"|href="/#radar"|' \
  "$work/PREJOB_Model_Pedagogic.html" > "$work/model-public.html"

mkdir -p "$dest/radar"
install -m 0644 "$work/radar-public.html" "$dest/radar/index.html"
install -m 0644 "$work/acp-public.html" "$dest/ACP_PREJOB_V6_11.html"
install -m 0644 "$work/acp-public.html" "$dest/index.html"
install -m 0644 "$work/model-public.html" "$dest/PREJOB_Model_Pedagogic.html"
# Keep existing bookmarks functional.
install -m 0644 "$work/radar-public.html" "$dest/RADAR_PREJOB_R1_1.html"
