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
  -e 's|</head>|<style>@media(max-width:600px){header nav{grid-template-columns:minmax(0,1fr) 74px;align-items:center;column-gap:12px;row-gap:8px}header .brand{width:100%;margin:0}header .institution-name{font-size:clamp(16px,4.4vw,20px);line-height:1.2}header .center-logo{margin:0}.wrap,header nav{padding-inline:16px}header nav{padding-block:8px}header .center-logo img{width:64px;height:64px}header .navlinks{justify-content:center;gap:0 4px}header .navlinks a{margin:0;padding:12px 2px;font-size:clamp(11px,3.4vw,14px);white-space:nowrap}.hero .wrap{padding-block:28px}.hero .eyebrow{margin-bottom:12px;letter-spacing:.12em}.hero h1{font-size:clamp(26px,6.4vw,36px);line-height:1.16;margin-block:0 12px}.hero p{font-size:16px;line-height:1.5}}</style></head>|' \
  "$work/ACP_PREJOB_V6_11.html" > "$work/acp-public.html"

sed \
  -e 's|<title>RADAR PREJOB – R1.1 \| Previzualizare</title>|<title>RADAR PREJOB</title>|' \
  -e 's|<div class="preview-note">RADAR PREJOB · R1.1 · PREVIZUALIZARE DE LUCRU</div>||' \
  -e '/^<\/main>$/i\<section class="radar-contact" aria-label="Inițiază un dialog"><h2>Inițiază un dialog</h2><div class="radar-contact-actions"><a href="mailto:contact@prejob.ro">Contactează ACP</a><a href="/#radar">Întoarcere pe pagina ACP</a></div><a href="mailto:contact@prejob.ro">contact@prejob.ro</a></section>' \
  -e 's|</head>|<style>.radar-contact{text-align:center;padding:24px 16px;background:var(--ice);color:var(--navy);font-size:14px}.radar-contact h2{font-size:19px;margin:0 0 8px}.radar-contact-actions{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;margin-bottom:8px}.radar-contact-actions a{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:6px 12px;border:1px solid var(--blue);border-radius:8px;text-decoration:none}.radar-contact-actions a:hover,.radar-contact-actions a:focus-visible{background:#fff}@media(max-width:600px){.top-in{min-height:60px}.brand-mark{flex-shrink:0}.brand-copy{line-height:1.2}.hero{padding:26px 0}.hero h1{margin:0 0 10px;line-height:1.1;font-size:clamp(20px,6.4vw,34px)}.lead{line-height:1.5}.entry-zone{padding-top:16px}.entry-grid{grid-template-columns:minmax(0,1fr)}.entry{padding:14px 16px}.entry strong{font-size:19px;margin-bottom:4px}.entry span,.entry .go{font-size:14px;line-height:1.4}.entry .go{display:block;margin-top:7px}}</style></head>|' \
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
