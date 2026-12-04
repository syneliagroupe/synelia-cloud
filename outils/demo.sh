#!/usr/bin/env bash
# Démo complète sans infrastructure : le vrai backend (dépôt frère), amont simulé, un Espace
# OpenStack et un Espace Proxmox imités, et la console branchée dessus en mode API.
# http://localhost:3000 — admin@synelia.cloud / Synelia!2026. Relancer remet tout à zéro.
set -euo pipefail
cd "$(dirname "$0")/.."
backend="${SYNELIA_BACKEND:-../synelia-cloud-backend}"
api="http://127.0.0.1:${API_PORT:-4000}/v1"

PORT="${API_PORT:-4000}" "$backend/tools/e2e/api.sh" &
trap 'kill $! 2>/dev/null' EXIT INT TERM
# Le mode est figé à la construction : la variable l'emporte sur `.env.local`.
NEXT_PUBLIC_API_URL="$api" bun run build
NEXT_PUBLIC_API_URL="$api" bun run start -p "${PORT:-3000}"
