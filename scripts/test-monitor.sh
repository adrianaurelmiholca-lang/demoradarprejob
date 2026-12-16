#!/bin/bash
set -Eeuo pipefail
root=$(mktemp -d)
trap 'rm -rf -- "$root"' EXIT
export PREJOB_HOME_DIR="$root"
export PREJOB_REPO_DIR="$root/repo"
export PREJOB_WEB_ROOT="$root/web"
export PREJOB_NOTIFY_TO=fixture@example.invalid
export PREJOB_SENDMAIL="$root/fake-sendmail"
export MAIL_OUT="$root/mail"
script="$(cd "$(dirname "$0")" && pwd)/monitor-cpanel.sh"
mkdir -p "$PREJOB_REPO_DIR/releases" "$PREJOB_WEB_ROOT/radar"
printf 'ACP\n' > "$PREJOB_REPO_DIR/releases/ACP_SITE_FINAL.html"
printf 'RADAR\n' > "$PREJOB_REPO_DIR/releases/RADAR_PREJOB_FINAL.html"
git -C "$PREJOB_REPO_DIR" init -q
git -C "$PREJOB_REPO_DIR" add .
git -C "$PREJOB_REPO_DIR" -c user.name=Fixture -c user.email=fixture@example.invalid commit -qm fixture
head=$(git -C "$PREJOB_REPO_DIR" rev-parse HEAD)
git -C "$PREJOB_REPO_DIR" update-ref refs/remotes/origin/production "$head"
cp "$PREJOB_REPO_DIR/releases/ACP_SITE_FINAL.html" "$PREJOB_WEB_ROOT/index.html"
cp "$PREJOB_REPO_DIR/releases/RADAR_PREJOB_FINAL.html" "$PREJOB_WEB_ROOT/radar/index.html"
printf '%s\n%s\n%s\n' "$head" "$(sha256sum "$PREJOB_WEB_ROOT/index.html" | awk '{print $1}')" "$(sha256sum "$PREJOB_WEB_ROOT/radar/index.html" | awk '{print $1}')" > "$root/prejob-deploy-state"
healthy_log() { printf 'APPROVED=%s\nPREJOB_NO_CHANGE_VERIFIED\n' "$head" > "$root/prejob-deploy-validation.log"; }
healthy_log
cat > "$PREJOB_SENDMAIL" <<'MAIL'
#!/bin/bash
cat >> "$MAIL_OUT"
MAIL
chmod +x "$PREJOB_SENDMAIL"
bash "$script" > "$root/result"
grep -q PREJOB_MONITOR_OK "$root/result"
test ! -e "$MAIL_OUT"
echo ERROR_TEST >> "$root/prejob-deploy-validation.log"
bash "$script" > "$root/result"
grep -q PREJOB_MONITOR_ALERT_SUBMITTED "$root/result"
grep -q SYNC_NOT_SUCCESSFUL "$MAIL_OUT"
before=$(wc -c < "$MAIL_OUT")
bash "$script" > "$root/result"
grep -q PREJOB_MONITOR_ALERT_ALREADY_SENT "$root/result"
test "$(wc -c < "$MAIL_OUT")" -eq "$before"
healthy_log
bash "$script" > "$root/result"
grep -q PREJOB_MONITOR_OK "$root/result"
test ! -e "$root/prejob-monitor-incident"
test "$(wc -c < "$MAIL_OUT")" -eq "$before"
echo manual-change >> "$PREJOB_WEB_ROOT/index.html"
bash "$script" > "$root/result"
grep -q ACP_LIVE_MISMATCH "$root/result"
grep -q ACP_STATE_HASH_MISMATCH "$root/result"
grep -q PREJOB_MONITOR_ALERT_SUBMITTED "$root/result"
grep -q manual-change "$PREJOB_WEB_ROOT/index.html"
cp "$PREJOB_REPO_DIR/releases/ACP_SITE_FINAL.html" "$PREJOB_WEB_ROOT/index.html"
healthy_log
touch -d '25 minutes ago' "$root/prejob-deploy-validation.log"
bash "$script" > "$root/result"
grep -q SYNC_LOG_STALE "$root/result"
grep -q PREJOB_MONITOR_ALERT_SUBMITTED "$root/result"
echo "PREJOB_MONITOR_FIXTURES_OK"
