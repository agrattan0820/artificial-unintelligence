#!/usr/bin/env bash
set -euo pipefail

[ ! -d '/agent/repos/artificial-unintelligence' ] || cd '/agent/repos/artificial-unintelligence' || exit $?

corepack enable
pnpm install --frozen-lockfile

# The workspace package entry point is dist/, which is gitignored.
pnpm --filter database build

# Browser binaries follow the lockfile Playwright version.
pnpm --filter client exec playwright install --with-deps chromium
