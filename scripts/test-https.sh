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
[[ $(cat web/.htaccess) == 'original hosting settings' && ! -e web/radar/.htaccess && ! -e home/.prejob-tls-v1 ]]
rm fail
run
run
grep -Fxq 'original hosting settings' web/.htaccess
for file in web/.htaccess web/radar/.htaccess; do
  [[ $(grep -c '^# BEGIN PREJOB HTTPS' "$file") == 1 ]]
  grep -Fq 'RewriteCond %{HTTPS} !=on' "$file"
done
echo PREJOB_TLS_ROLLBACK_OK
