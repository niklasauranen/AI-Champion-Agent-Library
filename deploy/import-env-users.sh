#!/usr/bin/env bash
# One-time, after the first deploy with the admin panel: copies AUTH_ALLOWED_EMAILS from the env file into the
# sign-in database's user list (deploy/import-env-users.cjs; docs/deploy-runbook.md, "Admin panel and user list").
# Runs inside the running app container, which has the env file's values and the auth-data volume.
# Run as the deployment user, from the repository checkout. Safe to run again. Pass --dry-run to only report.
set -Eeuo pipefail
cd "$(dirname "$(readlink -f "$0")")/.."
export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"
name="${APP_CONTAINER_NAME:-aic-agent-library}"
podman container exists "$name" || { echo "Import: container $name is not running; deploy first" >&2; exit 1; }
podman exec "$name" node -e "$(cat deploy/import-env-users.cjs)" -- "$@"
