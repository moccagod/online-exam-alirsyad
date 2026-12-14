#!/usr/bin/env bash
set -euo pipefail
umask 077

base=/var/lib/online-exam-cbt-db
secrets=/root/.config/online-exam-cbt-db
pod=online-exam-cbt-db

if podman pod exists "$pod"; then
  echo "CBT database pod already exists" >&2
  exit 1
fi
if ss -ltn | grep -Eq '127\.0\.0\.1:(5434|3006)[[:space:]]'; then
  echo "CBT database port is occupied" >&2
  exit 1
fi

install -d -m 0700 "$base/postgres" "$base/images" "$base/backups" "$secrets"
password="$(openssl rand -hex 32)"
printf 'POSTGRES_PASSWORD=%s\nPOSTGRES_DB=cbt_exam\n' "$password" > "$secrets/postgres.env"
podman pod create --name "$pod" -p 127.0.0.1:5434:5432 -p 127.0.0.1:3006:3000 >/dev/null
podman run -d --name online-exam-cbt-postgres --pod "$pod" \
  --env-file "$secrets/postgres.env" \
  -v "$base/postgres:/var/lib/postgresql/data:Z" \
  -v "$(dirname "$0")/init-roles.sql:/docker-entrypoint-initdb.d/01-roles.sql:ro" \
  docker.io/library/postgres:17 >/dev/null
until podman exec online-exam-cbt-postgres pg_isready -U postgres -d cbt_exam >/dev/null 2>&1; do sleep 1; done

jwt_secret="$(openssl rand -hex 32)"
printf 'PGRST_DB_URI=postgres://postgres:%s@127.0.0.1:5432/cbt_exam\nPGRST_DB_SCHEMAS=public\nPGRST_DB_ANON_ROLE=postgrest_anon\nPGRST_JWT_SECRET=%s\n' \
  "$password" "$jwt_secret" > "$secrets/postgrest.env"
POSTGREST_JWT_SECRET="$jwt_secret" node "$(dirname "$0")/create-service-jwt.cjs" > "$secrets/service.jwt"
podman run -d --name online-exam-cbt-postgrest --pod "$pod" \
  --env-file "$secrets/postgrest.env" \
  docker.io/postgrest/postgrest:v12.2.8 >/dev/null
echo 'CBT PostgreSQL 17 and PostgREST started on loopback ports 5434 and 3006.'
