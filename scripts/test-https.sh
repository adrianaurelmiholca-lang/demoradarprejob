#!/bin/bash
set -Eeuo pipefail
script="$(cd "$(dirname "$0")" && pwd)/secure-web.sh"
root=$(mktemp -d)
trap 'rm -rf -- "$root"' EXIT
cd "$root"
mkdir -p home web/radar bin
echo 'original hosting settings' > web/.htaccess
echo ACP >web/index.html
echo RADAR >web/radar/index.html
cat >bin/curl <<'MOCK'
#!/bin/bash
set -eu
dest=""
while [[ $# -gt 1 ]]; do
  if [[ $1 == -o ]]; then shift; dest=$1; fi
  shift
done
case "$1" in
  https://prejob.ro/) cp web/index.html "$dest"; echo 200;;
  https://radar.prejob.ro/) cp web/radar/index.html "$dest"; echo 200;;
  http://*) if [[ -e fail ]]; then echo 200; else echo "301 https://${1#http://}"; fi;;
  *) exit 2;;
esac
MOCK
chmod +x bin/curl
export PATH="$PWD/bin:$PATH"
run(){ bash "$script" "$PWD/web" "$PWD/home"; }
touch fail
if run; then exit 1;fi
[[ $(cat web/.htaccess) == 'original hosting settings' && ! -e web/radar/.htaccess && ! -e home/.prejob-tls-v2 ]]
rm fail
run
run
grep -Fxq 'original hosting settings' web/.htaccess
for file in web/.htaccess web/radar/.htaccess; do
  [[ $(grep -c '^# BEGIN PREJOB HTTPS' "$file") == 1 ]]
  grep -Fq 'RewriteCond %{HTTPS} !=on' "$file"
done
echo PREJOB_TLS_ROLLBACK_OK

# Simulate a v1 installation, then check drift protection and rollback.
for f in web/.htaccess web/radar/.htaccess; do
  sed -i -e 's/PREJOB HTTPS v2/PREJOB HTTPS v1/' -e 's/max-age=86400/max-age=300/' "$f"
done
rm home/.prejob-tls-v2
cp web/.htaccess saved
cp web/radar/.htaccess saved-radar
sed -i 's/max-age=300/max-age=600/' web/radar/.htaccess
if run; then exit 1;fi
cmp web/.htaccess saved
grep -q 'max-age=600' web/radar/.htaccess
cp saved-radar web/radar/.htaccess
touch fail
if run; then exit 1;fi
cmp saved web/.htaccess
cmp saved-radar web/radar/.htaccess
rm fail
run
for f in web/.htaccess web/radar/.htaccess; do
  grep -q 'max-age=86400' "$f"
  [[ $(grep -c '^# BEGIN PREJOB HTTPS' "$f") == 1 ]]
done
grep -Fxq 'original hosting settings' web/.htaccess
echo PREJOB_HSTS_MIGRATION_OK
