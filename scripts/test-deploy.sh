#!/bin/bash
# Exercise the real deploy script against temporary, non-production paths.
set -Eeuo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
root="$(mktemp -d)"
trap 'rm -rf -- "$root"' EXIT
repo="$root/repo"
dest="$root/web"
mkdir -p "$repo/releases" "$dest/radar" "$root/home"
git init -q "$repo"
git -C "$repo" config user.email test@example.invalid
git -C "$repo" config user.name "PREJOB CI"
page() { printf '<!doctype html><html><body>contact@prejob.ro %s</body></html>\n' "$1"; }
commit() { git -C "$repo" add releases; git -C "$repo" commit -qm "$1"; git -C "$repo" update-ref refs/remotes/origin/production "$(git -C "$repo" rev-parse HEAD)"; }
run() { PREJOB_REPO_DIR="$repo" PREJOB_WEB_ROOT="$dest" PREJOB_HOME_DIR="$root/home" PREJOB_GIT_BIN="$(command -v git)" bash "$here/deploy-final.sh"; }
page ACP1 > "$repo/releases/ACP_SITE_FINAL.html"
page RADAR1 > "$repo/releases/RADAR_PREJOB_FINAL.html"
commit baseline
cp "$repo/releases/ACP_SITE_FINAL.html" "$dest/index.html"
cp "$repo/releases/RADAR_PREJOB_FINAL.html" "$dest/radar/index.html"
run
test -s "$root/home/prejob-deploy-state"
page ACP2 > "$repo/releases/ACP_SITE_FINAL.html"
page RADAR2 > "$repo/releases/RADAR_PREJOB_FINAL.html"
commit release
run
cmp "$repo/releases/ACP_SITE_FINAL.html" "$dest/index.html"
cmp "$repo/releases/RADAR_PREJOB_FINAL.html" "$dest/radar/index.html"
test "$(find "$root/home" -name 'prejob-backup.*' -type d | wc -l | tr -d ' ')" = 1
printf 'manual edit\n' >> "$dest/index.html"
page ACP3 > "$repo/releases/ACP_SITE_FINAL.html"
commit next
if run; then echo 'FAIL: drift was not blocked'; exit 1; fi
grep -Fq 'manual edit' "$dest/index.html"
# A commit not explicitly promoted may not be deployed.
page ACP4 > "$repo/releases/ACP_SITE_FINAL.html"
git -C "$repo" add releases
git -C "$repo" commit -qm 'unapproved'
if run; then echo 'FAIL: unapproved HEAD was not blocked'; exit 1; fi
echo PREJOB_DEPLOY_FIXTURE_TESTS_OK

bash "$here/scripts/test-https.sh"
python3 "$here/scripts/policy.py"
# Fail closed on HTTPS rollout. Local fixtures remain offline.
if [[ ${GITHUB_ACTIONS:-} == true && ${GITHUB_EVENT_NAME:-} == push && ${GITHUB_REF:-} == refs/heads/main ]]; then
  python3 "$here/scripts/check-tls.py"
fi
