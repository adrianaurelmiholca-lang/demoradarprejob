#!/bin/bash
# Static PREJOB release deployment. The managed repository must be at the
# validated production ref. Never overwrite an unknown live-site change.
set -Eeuo pipefail
umask 077

repo="${PREJOB_REPO_DIR:-/home/prejobro/repositories/demoradarprejob}"
dest="${PREJOB_WEB_ROOT:-/home/prejobro/public_html}"
home_dir="${PREJOB_HOME_DIR:-/home/prejobro}"
git_bin="${PREJOB_GIT_BIN:-/usr/bin/git}"
state="$home_dir/prejob-deploy-state"
exec 9>"$home_dir/prejob-deploy.lock"
flock -n 9 || { echo "ERROR: another deployment is running"; exit 1; }
acp="$repo/releases/ACP_SITE_FINAL.html"
radar="$repo/releases/RADAR_PREJOB_FINAL.html"
live_acp="$dest/index.html"
live_radar="$dest/radar/index.html"

head="$("$git_bin" -C "$repo" rev-parse HEAD)"
approved="$("$git_bin" -C "$repo" rev-parse --verify refs/remotes/origin/production)"
[[ "$head" == "$approved" ]] || { echo "ERROR: HEAD is not the validated production ref"; exit 1; }
for f in "$acp" "$radar"; do
  [[ -f "$f" && ! -L "$f" && -s "$f" ]] || { echo "ERROR: missing release file"; exit 1; }
  grep -aiq '<!doctype html' "$f"
  grep -aiq '</html>' "$f"
  grep -Fq 'contact@prejob.ro' "$f"
  if grep -Fiq 'acprejob@gmail.com' "$f"; then echo "ERROR: obsolete contact"; exit 1; fi
done
for f in "$live_acp" "$live_radar"; do
  [[ -f "$f" && ! -L "$f" && -s "$f" ]] || { echo "ERROR: missing or unsafe live file"; exit 1; }
done
hash() { sha256sum -- "$1" | awk '{print $1}'; }
write_state() {
  local tmp
  tmp="$(mktemp "$home_dir/.prejob-state.XXXXXX")"
  printf '%s\n%s\n%s\n' "$head" "$(hash "$live_acp")" "$(hash "$live_radar")" > "$tmp"
  chmod 600 "$tmp"
  mv -f -- "$tmp" "$state"
}

install_mobile() {
# The RADAR page refers only to these immutable static assets.
# Stage under unique names, without replacing existing server content.
if grep -Fq 'rp-60-v1-manifest.webmanifest' "$radar"; then
  for asset in rp-60-v2-sw.js rp-60-v1-{manifest.webmanifest,sw.js,radar-192.png,radar-512.png}; do
    source_path="$repo/releases/$asset"
    target_path="$dest/radar/$asset"
    [[ -s "$source_path" && -f "$source_path" && ! -L "$source_path" && ! -L "$target_path" ]] || exit 1
    if [[ -e "$target_path" ]]; then
      [[ -f "$target_path" ]] && cmp -s -- "$source_path" "$target_path" || { echo "ERROR: mobile asset conflict"; exit 1; }
    else
      staged="$(mktemp "$dest/radar/.rp-mobile.XXXXXX")"
      install -m 0644 -- "$source_path" "$staged"
      ln -- "$staged" "$target_path"
      rm -f -- "$staged"
    fi
  done
fi

}
# Bootstrap is permitted only from an exact, known live baseline.
if cmp -s -- "$acp" "$live_acp" && cmp -s -- "$radar" "$live_radar"; then
  install_mobile
  # Only enable transport protection on a verified, unchanged live pair.
  if [[ "$dest" == /home/prejobro/public_html && "$home_dir" == /home/prejobro ]]; then
    bash "$repo/scripts/secure-web.sh" "$dest" "$home_dir"
  fi
  write_state
  echo "PREJOB_DEPLOY_OK no-content-change $head"
  exit 0
fi
[[ -f "$state" && ! -L "$state" ]] || { echo "ERROR: establish an identical live baseline first"; exit 1; }
mapfile -t previous < "$state"
[[ "${#previous[@]}" -eq 3 && "${previous[1]}" == "$(hash "$live_acp")" && "${previous[2]}" == "$(hash "$live_radar")" ]] || {
  echo "ERROR: live drift detected; deployment stopped to preserve manual changes"; exit 1;
}

install_mobile
# Validate TLS and migrate only an intact, managed block before replacing pages.
if [[ "$dest" == /home/prejobro/public_html && "$home_dir" == /home/prejobro ]]; then
  bash "$repo/scripts/secure-web.sh" "$dest" "$home_dir"
fi
# Back up both existing pages before changing either. Stage same-filesystem
# replacements and restore both from the backup if a change fails.
backup="$(mktemp -d "$home_dir/prejob-backup.XXXXXX")"
cp -p -- "$live_acp" "$backup/ACP_SITE_FINAL.html"
cp -p -- "$live_radar" "$backup/RADAR_PREJOB_FINAL.html"
tmp_acp=""
tmp_radar=""
changed=0
rollback() {
  local rc=$?
  trap - EXIT
  if [[ $rc -ne 0 && $changed -eq 1 ]]; then
    echo "ERROR: deployment failed; restoring backup $backup"
    install -m 0644 -- "$backup/ACP_SITE_FINAL.html" "$live_acp" || echo "CRITICAL: ACP restoration requires attention"
    install -m 0644 -- "$backup/RADAR_PREJOB_FINAL.html" "$live_radar" || echo "CRITICAL: RADAR restoration requires attention"
  fi
  [[ -z "$tmp_acp" ]] || rm -f -- "$tmp_acp"
  [[ -z "$tmp_radar" ]] || rm -f -- "$tmp_radar"
  exit "$rc"
}
trap rollback EXIT
tmp_acp="$(mktemp "$dest/.prejob-acp.XXXXXX")"
tmp_radar="$(mktemp "$dest/radar/.prejob-radar.XXXXXX")"
install -m 0644 -- "$acp" "$tmp_acp"
install -m 0644 -- "$radar" "$tmp_radar"
changed=1
mv -f -- "$tmp_acp" "$live_acp"
tmp_acp=""
mv -f -- "$tmp_radar" "$live_radar"
tmp_radar=""
cmp -s -- "$acp" "$live_acp"
cmp -s -- "$radar" "$live_radar"
write_state
changed=0
echo "PREJOB_DEPLOY_OK $head backup=$backup"
