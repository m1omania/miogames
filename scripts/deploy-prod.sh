#!/usr/bin/env bash
# Deploy Miogames to same VPS as Skachuha (separate compose).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
REMOTE="${DEPLOY_HOST:-skachuha-vps}"
REMOTE_DIR="${DEPLOY_DIR:-/opt/miogames}"

echo "==> Packing ${ROOT}"
tar czf /tmp/miogames-deploy.tgz \
  --exclude='.venv' --exclude='node_modules' --exclude='.git' \
  --exclude='backend/data' --exclude='*.db' --exclude='.env' \
  --exclude='frontend/dist' --exclude='frontend/tsconfig.tsbuildinfo' \
  --exclude='__pycache__' --exclude='.pytest_cache' \
  --exclude='.env.deploy' \
  -C "${ROOT}" .

echo "==> Ensuring remote dir ${REMOTE_DIR}"
ssh "${REMOTE}" "mkdir -p ${REMOTE_DIR}"

echo "==> Uploading to ${REMOTE}"
scp /tmp/miogames-deploy.tgz "${REMOTE}:/tmp/"

echo "==> Remote build + restart"
ssh "${REMOTE}" "set -e
  cd ${REMOTE_DIR}
  if [ -f .env.deploy ]; then cp -a .env.deploy /tmp/mg.env.bak; fi
  # Drop stale source trees so renames/deletes actually land (tar does not delete).
  rm -rf backend/app frontend/src
  tar xzf /tmp/miogames-deploy.tgz
  if [ -f /tmp/mg.env.bak ]; then mv /tmp/mg.env.bak .env.deploy; fi
  if [ ! -f .env.deploy ]; then cp .env.example .env.deploy; fi
  docker compose up -d --build
  # Attach to pricewatch caddy network if present
  if docker network inspect pricewatch_web >/dev/null 2>&1; then
    docker network connect pricewatch_web miogames-app-1 2>/dev/null || true
  fi
"

echo "==> Health"
ssh "${REMOTE}" "docker compose -f ${REMOTE_DIR}/docker-compose.yml exec -T app python -c \"import urllib.request; print(urllib.request.urlopen('http://127.0.0.1/api/health').read().decode())\""
echo "Done. Wire DNS + Caddy site block from deploy/Caddyfile.miogames if not yet."
