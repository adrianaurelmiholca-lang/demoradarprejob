#!/bin/bash
# Called under the deployment lock. Manage only the two approved virtual hosts.
set -Eeuo pipefail
umask 077
web=${1:?}
home=${2:?}
[[ -d $web && ! -L $web && -d $web/radar && ! -L $web/radar && -d $home ]]
[[ ! -e "$home/.prejob-tls-v2" ]] || exit 0
backup=$(mktemp -d "$home/prejob-https.XXXXXXXX")
dirs=("$web" "$web/radar")
hosts=(prejob.ro radar.prejob.ro)
changed=()
restore(){
  local rc=$? i f tmp
  trap - EXIT INT TERM HUP
  if ((rc)); then
    for i in "${changed[@]}"; do
      f="${dirs[i]}/.htaccess"
      if [[ -L $f ]] || ! cmp -s "$backup/$i.next" "$f"; then
        echo "Unexpected external update, review $backup" >&2
        continue
      fi
      if [[ -f $backup/$i.original ]]; then
        tmp=$(mktemp "${dirs[i]}/.prejob-restore.XXXXXXXX")
        cp -p "$backup/$i.original" "$tmp" && mv -fT "$tmp" "$f"
      else
        rm -- "$f"
      fi
    done
    echo "HTTPS stopped; backup $backup" >&2
  fi
  exit "$rc"
}
trap restore EXIT
trap 'exit 1' INT TERM HUP
verify(){
  local i host code
  for i in 0 1; do
    host=${hosts[i]}
    code=$(curl -q -fsS --max-time 12 --connect-timeout 5 --proto '=https' -o "$backup/$i.body" -w '%{http_code}' "https://$host/")
    [[ $code == 200 ]]
    cmp -s "$backup/$i.body" "${dirs[i]}/index.html"
  done
}
verify
for i in 0 1; do
  dir=${dirs[i]}
  f="$dir/.htaccess"
  [[ ! -L $f ]]
  host=${hosts[i]}
  {
    echo '# BEGIN PREJOB HTTPS v1'
    echo 'RewriteEngine On'
    printf 'RewriteCond %%{HTTP_HOST} ^%s(:80)?$ [NC]\n' "${host//./[.]}"
    echo 'RewriteCond %{HTTPS} !=on'
    echo 'RewriteCond %{REQUEST_URI} !^/[.]well-known/ [NC]'
    printf 'RewriteRule ^ https://%s%%{REQUEST_URI} [R=301,L,NE]\n' "$host"
    printf 'RewriteCond %%{HTTP_HOST} ^%s(:443)?$ [NC]\n' "${host//./[.]}"
    echo 'RewriteCond %{HTTPS} =on'
    echo 'RewriteRule ^ - [E=PREJOB_TLS:1]'
    echo '<IfModule mod_headers.c>' 
    echo 'Header always set X-Content-Type-Options "nosniff" env=PREJOB_TLS'
    echo 'Header always set X-Frame-Options "DENY" env=PREJOB_TLS'
    echo 'Header always set Referrer-Policy "no-referrer" env=PREJOB_TLS'
    echo 'Header always set Permissions-Policy "camera=(), microphone=(), geolocation=()" env=PREJOB_TLS'
    echo "Header always set Content-Security-Policy \"base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'\" env=PREJOB_TLS"
    echo 'Header always set Strict-Transport-Security "max-age=300" env=PREJOB_TLS'
    echo '</IfModule>'
    if ((i==1)); then echo 'AddType application/manifest+json .webmanifest'; fi
    echo '# END PREJOB HTTPS v1'
  } > "$backup/$i.block"
  # v2 replaces only the exact prefix installed by v1. Keep all hosting rules.
  cp "$backup/$i.block" "$backup/$i.v1"
  sed -e 's/PREJOB HTTPS v1/PREJOB HTTPS v2/' -e 's/max-age=300"/max-age=86400"/' "$backup/$i.v1" > "$backup/$i.block"
  if [[ -e $f ]]; then
    [[ -f $f && -O $f ]]
    cp -p "$f" "$backup/$i.original"
    if grep -Fq '# BEGIN PREJOB HTTPS' "$f"; then
      if head -c "$(wc -c < "$backup/$i.block")" "$f" | cmp -s - "$backup/$i.block"; then
        continue
      fi
      size=$(wc -c < "$backup/$i.v1")
      head -c "$size" "$backup/$i.original" | cmp -s - "$backup/$i.v1"
      tail -c "+$((size+1))" "$backup/$i.original" > "$backup/$i.remainder"
    else
      cp "$backup/$i.original" "$backup/$i.remainder"
    fi
  fi
  cp "$backup/$i.block" "$backup/$i.next"
  if [[ -f $backup/$i.remainder ]]; then cat "$backup/$i.remainder" >> "$backup/$i.next"; fi
  tmp=$(mktemp "$dir/.prejob-tls.XXXXXXXX")
  install -m 0644 "$backup/$i.next" "$tmp"
  if [[ -f $backup/$i.original ]]; then
    chmod --reference="$backup/$i.original" "$tmp"
    [[ ! -L $f ]] && cmp -s "$backup/$i.original" "$f" || exit 1
    changed+=("$i")
    mv -fT "$tmp" "$f"
  else
    changed+=("$i")
    ln -T "$tmp" "$f"
    rm -- "$tmp"
  fi
done
verify
for host in "${hosts[@]}"; do
  dest=$(curl -q -sS --max-time 10 --proto '=http' -o /dev/null -w '%{http_code} %{redirect_url}' "http://$host/")
  [[ $dest == "301 https://$host/" || $dest == "308 https://$host/" ]]
done
printf '%s\n' "$backup" > "$backup/state"
ln -T "$backup/state" "$home/.prejob-tls-v2"
echo "PREJOB_HTTPS_OK backup=$backup"
