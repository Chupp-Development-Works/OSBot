#!/bin/bash
# Runs OSBot in Docker on a server, so you can open it from other machines on your network.
# It starts by itself with the server. Run it as root, from a copy of OSBot:
#
#   bash install/docker.sh
#
# Run it again at any time to update, or after you change .env. Your bots and settings stay the same.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

fail() { echo "OSBot: $1" >&2; exit 1; }
get() { sed -n "s/^$1=//p" .env | tail -n 1; }
# Fills in a setting only when it is missing or empty.
keep_or_set() {
  [ -z "$(get "$1")" ] || return 0
  sed -i "/^$1=/d" .env
  [ -z "$(tail -c 1 .env)" ] || echo >>.env
  echo "$1=$2" >>.env
}

main() {
  [ "$(id -u)" = 0 ] || fail "run this as root"
  command -v docker >/dev/null || fail "Docker isn't installed. See https://docs.docker.com/engine/install/"
  docker compose version >/dev/null 2>&1 || fail "this needs Docker Compose, the \"docker compose\" command"

  if [ -d /run/systemd/system ]; then
    systemctl enable --quiet --now docker
  else
    echo "This machine doesn't use systemd, so make sure yourself that Docker starts with it."
  fi
  docker info >/dev/null 2>&1 || fail "Docker isn't running"

  local address
  address=$(ip -4 route get 1.1.1.1 2>/dev/null | sed -n 's/.* src \([0-9.]*\).*/\1/p' | head -n 1) || true
  [ -n "$address" ] || address=$(hostname -I | awk '{print $1}')
  [ -n "$address" ] || fail "could not find this machine's address"

  # Only root can read .env, since it holds the password.
  (umask 077 && touch .env)
  chmod 600 .env
  keep_or_set OSBOT_LISTEN 0.0.0.0
  keep_or_set OSBOT_PASSWORD "$(od -An -tx1 -N12 /dev/urandom | tr -d ' \n')"
  keep_or_set TZ "$(cat /etc/timezone 2>/dev/null || echo UTC)"

  # Only for the command that the editor shows for an update. It's written again each time, in case
  # the folder moved.
  sed -i '/^OSBOT_FOLDER=/d' .env
  case "$PWD" in *[!A-Za-z0-9_./-]*) ;; *) echo "OSBOT_FOLDER=$PWD" >>.env ;; esac

  # OSBot doesn't run as root in Docker, so its files have to belong to its user. They include your
  # bot tokens, so nobody else can open the folder.
  mkdir -p data
  chown -R 1000:1000 data
  chmod 700 data

  docker compose up -d --build || fail "it didn't start. If something else uses port 3100, stop that first, then run this again"

  local tries=0
  until docker compose exec -T osbot node -e 'fetch("http://127.0.0.1:3100/api/me").then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))' 2>/dev/null; do
    tries=$((tries + 1))
    [ "$tries" -lt 15 ] || fail "it does not answer. Look at: docker compose logs"
    sleep 1
  done

  echo
  echo "Done. OSBot is running, and starts by itself with this machine."
  echo
  echo "  Open      http://$address:3100"
  echo "  Password  to see it, run: grep OSBOT_PASSWORD $PWD/.env"
  echo
  echo "If you changed how you sign in, that still counts. Otherwise, only use it on a network you"
  echo "trust, since the password isn't encrypted on its way."
  echo
  echo "To sign in with Cloudflare, Google or Discord, select your account at the top right, then"
  echo "Sign-in settings."
  echo
  echo "  docker compose ps        is it running?"
  echo "  docker compose stop      stop it until you start it again"
  echo "  docker compose start     start it again"
  echo
  echo "Run those in $PWD."
}

main "$@"
