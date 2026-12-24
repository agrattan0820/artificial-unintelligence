#!/usr/bin/env bash
set -euo pipefail

[ ! -d '/agent/repos/artificial-unintelligence' ] || cd '/agent/repos/artificial-unintelligence' || exit $?
REPO_ROOT="$(pwd)"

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

# migrate/seed read packages/database/.env through tsx, which keeps variables
# already present in the environment and does not treat the file as shell.
# Parse the file the same way, and do not export it into the app processes.
dotenv_get() {
  local file="$1"
  local key="$2"
  node -e '
    const fs = require("node:fs");
    const { parseEnv } = require("node:util");
    const file = process.argv[1];
    const key = process.argv[2];
    if (!fs.existsSync(file)) process.exit(0);
    const value = parseEnv(fs.readFileSync(file, "utf8"))[key];
    if (value) process.stdout.write(value);
  ' "$file" "$key"
}

# Match migrate/seed: tsx fills unset vars from the env file, then the
# connection string is POSTGRES_URL ?? DATABASE_URL.
EFFECTIVE_POSTGRES_URL="${POSTGRES_URL:-}"
if [ -z "${EFFECTIVE_POSTGRES_URL}" ]; then
  EFFECTIVE_POSTGRES_URL="$(dotenv_get packages/database/.env POSTGRES_URL)"
fi
EFFECTIVE_DATABASE_URL="${DATABASE_URL:-}"
if [ -z "${EFFECTIVE_DATABASE_URL}" ]; then
  EFFECTIVE_DATABASE_URL="$(dotenv_get packages/database/.env DATABASE_URL)"
fi
DB_URL="${EFFECTIVE_POSTGRES_URL:-${EFFECTIVE_DATABASE_URL}}"
if [ -z "${DB_URL}" ]; then
  echo "packages/database/.env is missing DATABASE_URL/POSTGRES_URL" >&2
  exit 1
fi

# migrate.ts exits 0 on some failures and can hang after a connected error.
if ! timeout 60 pnpm --filter database db:migrate:run; then
  echo "Database migration failed or timed out" >&2
  exit 1
fi
psql "${DB_URL}" -tAc "SELECT 1 FROM information_schema.tables WHERE table_name='users'" | grep -q 1

question_count="$(psql "${DB_URL}" -tAc 'SELECT count(*) FROM questions')"
if [ "${question_count}" = "0" ]; then
  pnpm --filter database db:seed
fi

# Refresh gitignored build output before launching apps that import "database".
# tsx --watch may restart the API when dist changes, so wait for ping again later.
pnpm --filter database build

start_tmux() {
  local name="$1"
  local command="$2"
  if tmux has-session -t "$name" 2>/dev/null; then
    return 0
  fi
  tmux new-session -d -s "$name" "$command"
}

start_server() {
  start_tmux au-server "cd '${REPO_ROOT}/apps/server' && E2E_TESTING=true pnpm run dev 2>&1 | tee /tmp/au-server.log"
}

# Next.js may exit once to print an upgrade reminder; retry so the client stays up.
start_client() {
  start_tmux au-client "cd '${REPO_ROOT}/apps/client' && E2E_TESTING=true pnpm run dev 2>&1 | tee /tmp/au-client.log"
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

if ! curl -sf -o /dev/null http://localhost:8080/ping; then
  tmux kill-session -t au-server 2>/dev/null || true
  start_server
fi

if ! wait_for_http http://localhost:8080/ping 30; then
  echo "API server did not become ready" >&2
  exit 1
fi

# Database rebuild can restart a watched API process.
if ! wait_for_http http://localhost:8080/ping 30; then
  echo "API server did not recover after the database package build" >&2
  exit 1
fi

if ! curl -sf -o /dev/null http://localhost:3000; then
  tmux kill-session -t au-client 2>/dev/null || true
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
