#!/usr/bin/env bash
set -euo pipefail

[ ! -d '/agent/repos/artificial-unintelligence' ] || cd '/agent/repos/artificial-unintelligence' || exit $?

corepack enable
pnpm install --frozen-lockfile

# Browser binaries follow the lockfile Playwright version.
pnpm --filter client exec playwright install --with-deps chromium
