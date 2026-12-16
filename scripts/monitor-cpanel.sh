#!/bin/bash
# Non-destructive server-side monitoring. Never edits the live pages or Git.
set -Eeuo pipefail
umask 077
home_dir="${PREJOB_HOME_DIR:-/home/prejobro}"
repo="${PREJOB_REPO_DIR:-$home_dir/repositories/demoradarprejob}"
web="${PREJOB_WEB_ROOT:-$home_dir/public_html}"
recipient="${PREJOB_NOTIFY_TO:?Set PREJOB_NOTIFY_TO privately in cron}"
log="$home_dir/prejob-deploy-validation.log"
state="$home_dir/prejob-deploy-state"
incident="$home_dir/prejob-monitor-incident"
[[ "$recipient" =~ ^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$ ]] || { echo "MONITOR_ERROR invalid recipient"; exit 2; }
exec 9>"$home_dir/prejob-monitor.lock"
flock -n 9 || exit 0
# Do not inspect a deployment while its sync lock is held.
exec 8>"$home_dir/prejob-deploy-sync.lock"
flock -n 8 || { echo "MONITOR_DEFERRED deployment in progress"; exit 0; }
printf 'PREJOB_MONITOR %s\n' "$(date -Is)"
codes=()
problem() { codes+=("$1"); }
safe_file() { [[ -f "$1" && ! -L "$1" && -s "$1" ]]; }
hash() { sha256sum -- "$1" | awk '{print $1}'; }
approved=""
if safe_file "$log"; then
  age=$(( $(date +%s) - $(stat -c %Y -- "$log") ))
  if (( age > 900 || age < -60 )); then problem SYNC_LOG_STALE; fi
  if ! tail -n 1 "$log" | grep -Eq '^PREJOB_(NO_CHANGE_VERIFIED|DEPLOY_OK( |$))'; then
    problem SYNC_NOT_SUCCESSFUL
  fi
  approved=$(sed -n 's/^APPROVED=\([a-f0-9]\{40\}\)$/\1/p' "$log" | tail -n 1)
  [[ -n "$approved" ]] || problem SYNC_APPROVAL_MISSING
else
  problem SYNC_LOG_MISSING
fi
head=$(git -C "$repo" rev-parse --verify HEAD 2>/dev/null || true)
remote=$(git -C "$repo" rev-parse --verify refs/remotes/origin/production 2>/dev/null || true)
if [[ -z "$head" || "$head" != "$remote" || ( -n "$approved" && "$head" != "$approved" ) ]]; then
  problem REPOSITORY_NOT_AT_APPROVED_RELEASE
fi
if ! dirty=$(git -C "$repo" status --porcelain --untracked-files=normal 2>/dev/null) || [[ -n "$dirty" ]]; then
  problem REPOSITORY_DIRTY_OR_UNREADABLE
fi
acp="$web/index.html"
radar="$web/radar/index.html"
if ! safe_file "$acp" || ! cmp -s -- "$repo/releases/ACP_SITE_FINAL.html" "$acp"; then
  problem ACP_LIVE_MISMATCH
fi
if ! safe_file "$radar" || ! cmp -s -- "$repo/releases/RADAR_PREJOB_FINAL.html" "$radar"; then
  problem RADAR_LIVE_MISMATCH
fi
if safe_file "$state"; then
  mapfile -t previous < "$state"
  if [[ "${#previous[@]}" -ne 3 ]]; then
    problem INVALID_DEPLOY_STATE
  else
    [[ -n "$head" && "${previous[0]}" == "$head" ]] || problem DEPLOY_STATE_COMMIT_MISMATCH
    if safe_file "$acp"; then
      [[ "${previous[1]}" == "$(hash "$acp")" ]] || problem ACP_STATE_HASH_MISMATCH
    fi
    if safe_file "$radar"; then
      [[ "${previous[2]}" == "$(hash "$radar")" ]] || problem RADAR_STATE_HASH_MISMATCH
    fi
  fi
else
  problem DEPLOY_STATE_MISSING
fi
sendmail="${PREJOB_SENDMAIL:-/usr/sbin/sendmail}"
if [[ ! -x "$sendmail" && -z "${PREJOB_SENDMAIL:-}" ]]; then sendmail=/usr/lib/sendmail; fi
if [[ ! -x "$sendmail" ]]; then
  problem MAIL_TRANSPORT_UNAVAILABLE
fi
if (( ${#codes[@]} == 0 )); then
  if [[ -e "$incident" ]]; then rm -f -- "$incident"; fi
  echo "PREJOB_MONITOR_OK mail_transport_available"
  exit 0
fi
fingerprint=$(printf '%s\n' "${codes[@]}" | LC_ALL=C sort -u)
printf 'PREJOB_MONITOR_INCIDENT\n%s\n' "$fingerprint"
if [[ -f "$incident" && "$(<"$incident")" == "$fingerprint" ]]; then
  echo "PREJOB_MONITOR_ALERT_ALREADY_SENT"
  exit 0
fi
# Persist a fingerprint only after local mail submission succeeds; retry otherwise.
if [[ ! -x "$sendmail" ]]; then
  echo "PREJOB_MONITOR_ALERT_FAILED no sendmail"
  exit 1
fi
if {
  printf 'To: %s\nSubject: [ACP PREJOB] Incident tehnic\nContent-Type: text/plain; charset=UTF-8\n\n' "$recipient"
  printf 'Incident tehnic detectat: %s\n\n%s\n\n' "$(date -Is)" "$fingerprint"
  printf 'Monitorizarea nu modifica fisierele publicate. Verificati sincronizarea si integritatea prin fluxul autorizat GitHub/cPanel. Nu suprascrieti modificarile necunoscute.\n'
} | "$sendmail" -t -oi; then
  tmp=$(mktemp "$home_dir/.prejob-monitor-incident.XXXXXX")
  printf '%s\n' "$fingerprint" > "$tmp"
  mv -f -- "$tmp" "$incident"
  echo "PREJOB_MONITOR_ALERT_SUBMITTED"
else
  echo "PREJOB_MONITOR_ALERT_FAILED"
  exit 1
fi
