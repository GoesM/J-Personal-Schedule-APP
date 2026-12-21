#!/bin/bash
# Install from a reviewed deploy checkout, on a Debian/Ubuntu host with nginx TLS.
set -euo pipefail
cd "$(dirname "$0")"
test "$(id -u)" = 0 || { echo "Run as root"; exit 1; }
for bin in /usr/bin/gunicorn nginx curl python3 runuser; do command -v "$bin" >/dev/null; done
test -n "$1" && test -f "$1" || { echo "Pass the absolute nginx TLS vhost path"; exit 1; }
vhost=$(realpath "$1")
[[ "$vhost" = /etc/nginx/* ]] || exit 1
include='    include /etc/nginx/snippets/jschedule.conf;'
if ! grep -Fqx "$include" "$vhost"; then
  # Never guess the target when there are multiple virtual hosts.
  test "$(grep -Ec '^\s*server\s*\{' "$vhost")" = 1 && grep -Eq 'listen .*ssl' "$vhost" || {
    echo "Select the HTTPS block manually and insert: $include"; exit 1; }
fi
nginx -t
python3 -B -m unittest -q test_api
id jschedule >/dev/null 2>&1 || useradd --system --user-group --home-dir /var/lib/jschedule --shell /usr/sbin/nologin jschedule
install -d -o jschedule -g jschedule -m 0700 /var/lib/jschedule /var/lib/jschedule/backups
install -d -m 0755 /opt/jschedule /etc/nginx/snippets
install -d -m 0700 /etc/jschedule
stamp=$(date -u +%Y%m%dT%H%M%S%NZ)
backup=/etc/jschedule/before-$stamp
mkdir -m 700 "$backup"
snippet=/etc/nginx/snippets/jschedule.conf
zone=/etc/nginx/conf.d/jschedule-limit.conf
unit=/etc/systemd/system/jschedule.service
files=("$vhost" "$snippet" "$zone" "$unit" /opt/jschedule/app.py /opt/jschedule/manage.py)
for file in "${files[@]}"; do
  if test -f "$file"; then cp -a --parents "$file" "$backup/"; fi
done
if test -f /var/lib/jschedule/schedule.sqlite3; then
  runuser -u jschedule -- python3 -B /opt/jschedule/manage.py backup "/var/lib/jschedule/backups/$stamp.sqlite3"
fi
rollback() {
  trap - ERR
  set +e
  for file in "${files[@]}"; do
    if test -f "$backup$file"; then cp -a "$backup$file" "$file"
    elif test "$file" != "$vhost"; then rm -f -- "$file"; fi
  done
  systemctl daemon-reload
  if test -f "$unit"; then systemctl restart jschedule; else systemctl stop jschedule; fi
  nginx -t && systemctl reload nginx
  echo "Installation failed. Configuration restored from $backup" >&2
  exit 1
}
trap rollback ERR
install -m 0644 app.py manage.py /opt/jschedule/
install -m 0644 jschedule.service "$unit"
install -m 0644 jschedule.conf "$snippet"
printf '%s\n' 'limit_req_zone $binary_remote_addr zone=jschedule_requests:1m rate=12r/s;' >"$zone"
if ! grep -Fqx "$include" "$vhost"; then
  sed -i "/^\s*server\s*{/a\\$include" "$vhost"
fi
nginx -t
runuser -u jschedule -- python3 -B /opt/jschedule/manage.py init
systemctl daemon-reload
systemctl restart jschedule
curl -fsS --retry 6 --retry-all-errors --retry-delay 1 --unix-socket /run/jschedule/api.sock http://localhost/health
systemctl reload nginx
systemctl enable jschedule
echo "Installed. Verify /jschedule/health over HTTPS. Previous configuration: $backup"
