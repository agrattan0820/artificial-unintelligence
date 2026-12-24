#!/usr/bin/env bash
set -euo pipefail

[ ! -d '/agent/repos/artificial-unintelligence' ] || cd '/agent/repos/artificial-unintelligence' || exit $?

# Local-only defaults for Cloud Agent VMs. Never overwrite files a developer
# or secret store already created, and never put production credentials here.
DB_URL='postgresql://ubuntu:ubuntu@localhost:5432/artificial_unintelligence'

if [ ! -f apps/server/.env ]; then
  cat > apps/server/.env <<EOF
PORT=8080
DATABASE_URL=${DB_URL}
POSTGRES_URL=${DB_URL}
REDIS_URL=redis://localhost:6379
APP_URL=http://localhost:3000
E2E_TESTING=true
EOF
fi

if [ ! -f apps/client/.env.local ]; then
  cat > apps/client/.env.local <<EOF
NEXT_PUBLIC_API_URL=http://localhost:8080
DATABASE_URL=${DB_URL}
POSTGRES_URL=${DB_URL}
E2E_TESTING=true
NEXTAUTH_URL=http://localhost:3000
NEXTAUTH_SECRET=local-e2e-only-not-a-production-secret
EOF
fi

if [ ! -f packages/database/.env ]; then
  cat > packages/database/.env <<EOF
DATABASE_URL=${DB_URL}
POSTGRES_URL=${DB_URL}
EOF
fi
