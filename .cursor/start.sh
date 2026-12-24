#!/usr/bin/env bash
set -euo pipefail

[ ! -d '/agent/repos/artificial-unintelligence' ] || cd '/agent/repos/artificial-unintelligence' || exit $?

sudo service postgresql start
sudo service redis-server start

# Local role/database for this VM only.
if ! sudo -u postgres psql -tAc "SELECT 1 FROM pg_roles WHERE rolname='ubuntu'" | grep -q 1; then
  sudo -u postgres psql -c "CREATE USER ubuntu WITH PASSWORD 'ubuntu' SUPERUSER;"
fi
if ! sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname='artificial_unintelligence'" | grep -q 1; then
  sudo -u postgres psql -c "CREATE DATABASE artificial_unintelligence OWNER ubuntu;"
fi

bash .cursor/write-local-env.sh

# migrate.ts currently logs failures without a non-zero exit, so confirm tables exist.
pnpm --filter database db:migrate:run
PGPASSWORD=ubuntu psql -h localhost -U ubuntu -d artificial_unintelligence -tAc "SELECT 1 FROM information_schema.tables WHERE table_name='users'" | grep -q 1

question_count="$(PGPASSWORD=ubuntu psql -h localhost -U ubuntu -d artificial_unintelligence -tAc 'SELECT count(*) FROM questions')"
if [ "${question_count}" = "0" ]; then
  pnpm --filter database db:seed
fi

start_tmux() {
  local name="$1"
  local command="$2"
  if tmux has-session -t "$name" 2>/dev/null; then
    return 0
  fi
  tmux new-session -d -s "$name" "$command"
}

start_tmux au-server "cd /agent/repos/artificial-unintelligence/apps/server && E2E_TESTING=true pnpm run dev 2>&1 | tee /tmp/au-server.log"

# Next.js may exit once to print an upgrade reminder; retry so the client stays up.
start_client() {
  start_tmux au-client "cd /agent/repos/artificial-unintelligence/apps/client && E2E_TESTING=true pnpm run dev 2>&1 | tee /tmp/au-client.log"
}

wait_for_http() {
  local url="$1"
  local attempts="${2:-60}"
  local i
  for i in $(seq 1 "$attempts"); do
    if curl -sf -o /dev/null "$url"; then
      return 0
    fi
    sleep 1
  done
  return 1
}

if ! wait_for_http http://localhost:8080/ping 30; then
  echo "API server did not become ready" >&2
  exit 1
fi

if ! curl -sf -o /dev/null http://localhost:3000; then
  start_client
  if ! wait_for_http http://localhost:3000 15; then
    tmux kill-session -t au-client 2>/dev/null || true
    start_client
    wait_for_http http://localhost:3000 60
  fi
  # The reminder can let the first boot answer once and then exit.
  sleep 2
  if ! curl -sf -o /dev/null http://localhost:3000; then
    tmux kill-session -t au-client 2>/dev/null || true
    start_client
    wait_for_http http://localhost:3000 60
  fi
fi

# Warm first-compile routes so Playwright's short host-room assertion is stable.
curl -sf -o /dev/null http://localhost:3000/
curl -sf -o /dev/null http://localhost:3000/how-to-play
curl -sf -o /dev/null http://localhost:3000/privacy-policy
curl -sf -o /dev/null -c /tmp/au-warm-cookies.txt 'http://localhost:3000/api/auth/test-login?nickname=Warm'
curl -sf -o /dev/null -b /tmp/au-warm-cookies.txt -L 'http://localhost:3000/api/host?nickname=Warm'
