#!/usr/bin/env bash
set -euo pipefail

# System packages change rarely; keep them in the base layer.
cd /tmp

sudo apt-get update
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y \
  postgresql \
  postgresql-client \
  redis-server
