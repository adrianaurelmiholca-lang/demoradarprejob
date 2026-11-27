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
  -e 's|</head>|<style>.radar-pedagogy{background:#142d43;color:#fff;padding:clamp(24px,5vw,52px);font:16px/1.65 Arial,sans-serif}.radar-pedagogy .ped-eyebrow{font-size:11px;letter-spacing:2.5px;text-transform:uppercase;font-weight:bold;color:#d3bd8d}.radar-pedagogy h2{font:normal clamp(30px,5vw,54px)/1.15 Georgia,serif;margin:12px 0}.radar-pedagogy p{color:#d1dde3}.radar-pedagogy .ped-grid{list-style:none;padding:0;margin:24px 0;gap:16px}.radar-pedagogy .ped-step{display:block;padding:18px;background:#fff;color:#142d43;border:0;border-top:3px solid #a68b54;border-radius:0}.radar-pedagogy .ped-top{display:flex;justify-content:space-between;align-items:center;color:#806839;font-size:13px;letter-spacing:2px}.radar-pedagogy h3{font:normal 21px/1.2 Georgia,serif;margin:12px 0 6px}.radar-pedagogy .ped-step p{color:#53636a;margin:0;font-size:15px}.radar-pedagogy .ped-end strong{font:normal 28px Georgia,serif}@media(max-width:600px){.radar-pedagogy .ped-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.radar-pedagogy .ped-step{padding:12px}.radar-pedagogy h3{font-size:18px}}.radar-contact{text-align:center;padding:24px 16px;background:var(--ice);color:var(--navy);font-size:14px}.radar-contact h2{font-size:19px;margin:0 0 8px}.radar-contact-actions{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;margin-bottom:8px}.radar-contact-actions a{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:6px 12px;border:1px solid var(--blue);border-radius:8px;text-decoration:none}.radar-contact-actions a:hover,.radar-contact-actions a:focus-visible{background:#fff}@media(max-width:600px){.top-in{min-height:60px}.brand-mark{flex-shrink:0}.brand-copy{line-height:1.2}.hero{padding:26px 0}.hero h1{margin:0 0 10px;line-height:1.1;font-size:clamp(20px,6.4vw,34px)}.lead{line-height:1.5}.entry-zone{padding-top:16px}.entry-grid{grid-template-columns:minmax(0,1fr)}.entry{padding:14px 16px}.entry strong{font-size:19px;margin-bottom:4px}.entry span,.entry .go{font-size:14px;line-height:1.4}.entry .go{display:block;margin-top:7px}}</style></head>|' \
  "$work/RADAR_PREJOB_R1_1.html" > "$work/radar-public.html"

sed \
  -e 's|href="RADAR_PREJOB_R1_1.html"|href="/radar/"|' \
  -e 's|href="ACP_PREJOB_V6_11.html#radar"|href="/#radar"|' \
  "$work/PREJOB_Model_Pedagogic.html" > "$work/model-public.html"

# Reuse the six illustrated steps from the dedicated pedagogical page.
sed -n 's|.*<div class="eyebrow">Fundamentul pedagogic</div>\(.*\)<a class="btn" href="/radar/">Continuă către RADAR PREJOB</a>.*|<section class="radar-pedagogy" aria-labelledby="ped-title"><div class="ped-eyebrow">Fundamentul pedagogic</div>\1</div></section>|p' "$work/model-public.html" \
  | sed 's|<h1 id="ped-title">\(.*PREJOB\)</h1>|<h2 id="ped-title">\1</h2>|;s|<h4>|<h3>|g;s|</h4>|</h3>|g' > "$work/pedagogy.html"
test -s "$work/pedagogy.html"
awk ' /<section class="ped-model" aria-labelledby="ped-title">/ {
  sub(/<section class="ped-model" aria-labelledby="ped-title">.*<\/section><\/div><\/section>/, "</div></section>")
  print
  while ((getline line < fragment) > 0) print line
  close(fragment)
  next
}
{ print }' fragment="$work/pedagogy.html" "$work/radar-public.html" > "$work/radar-pedagogy.html"

mkdir -p "$dest/radar"
install -m 0644 "$work/radar-pedagogy.html" "$dest/radar/index.html"
install -m 0644 "$work/acp-public.html" "$dest/ACP_PREJOB_V6_11.html"
install -m 0644 "$work/acp-public.html" "$dest/index.html"
install -m 0644 "$work/model-public.html" "$dest/PREJOB_Model_Pedagogic.html"
# Keep existing bookmarks functional.
install -m 0644 "$work/radar-pedagogy.html" "$dest/RADAR_PREJOB_R1_1.html"
