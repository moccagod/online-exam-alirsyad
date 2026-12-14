#!/usr/bin/env bash
set -euo pipefail
umask 077
base=/var/lib/online-exam-cbt-db
production=/var/www/online-exam-cbt/online-exam-backend
rollback="$base/rollback-backend"
secrets=/root/.config/online-exam-cbt-db

test -d "$rollback"
test -f "$base/backend-changes.tar"
grep -q '^SUPABASE_URL=https://fyigtwyftzqsqgxbwevj.supabase.co' "$production/.env"
if podman exec --env-file "$secrets/source-db.env" online-exam-cbt-postgres psql -X -Atc \
  "select count(*) from public.exam_sessions where status <> 'finished'" | grep -qv '^0$'; then
  echo 'Non-finished CBT exam sessions found; aborting cutover.' >&2
  exit 1
fi

rollback_production() {
  echo 'Cutover failed; restoring the original CBT backend and Supabase configuration.' >&2
  cp -a "$rollback/.env" "$production/.env"
  cp -a "$rollback/src/." "$production/src/"
  cp -a "$rollback/dist/." "$production/dist/"
  pm2 restart online-exam-cbt-backend --update-env || true
}
trap rollback_production ERR

pm2 stop online-exam-cbt-db-test
pm2 stop online-exam-cbt-backend
podman exec --env-file "$secrets/source-db.env" online-exam-cbt-postgres \
  pg_dump -Fc --schema=public --no-owner --no-acl > "$base/source-final.dump"
podman cp "$base/source-final.dump" online-exam-cbt-postgres:/tmp/source-final.dump
podman exec online-exam-cbt-postgres pg_restore -l /tmp/source-final.dump >/dev/null

podman stop online-exam-cbt-postgrest
podman exec online-exam-cbt-postgres dropdb --force -U postgres cbt_exam
podman exec online-exam-cbt-postgres createdb -U postgres cbt_exam
podman exec online-exam-cbt-postgres psql -v ON_ERROR_STOP=1 -U postgres -d cbt_exam \
  -c 'CREATE SCHEMA extensions; CREATE EXTENSION "uuid-ossp" WITH SCHEMA extensions;'
podman exec online-exam-cbt-postgres pg_restore -L /tmp/restore.list \
  --no-owner --no-acl --exit-on-error -U postgres -d cbt_exam /tmp/source-final.dump
podman exec online-exam-cbt-postgres psql -v ON_ERROR_STOP=1 -U postgres -d cbt_exam \
  -c 'GRANT USAGE ON SCHEMA public, extensions TO service_role; GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role; GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role; GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;'
podman start online-exam-cbt-postgrest
podman exec --env-file "$secrets/source-db.env" online-exam-cbt-postgres psql -X -At -f /tmp/counts.sql > "$base/source-final-counts.txt"
podman exec online-exam-cbt-postgres psql -X -U postgres -d cbt_exam -At -f /tmp/counts.sql > "$base/target-final-counts.txt"
diff -u "$base/source-final-counts.txt" "$base/target-final-counts.txt"

tar -xf "$base/backend-changes.tar" -C "$production" --strip-components=1
cp -a "$base/staging-backend/dist/." "$production/dist/"
printf '\nPOSTGREST_URL=http://127.0.0.1:3006\nPOSTGREST_JWT=%s\nEXAM_IMAGE_DIR=/var/lib/online-exam-cbt-db/images\n' \
  "$(cat "$secrets/service.jwt")" >> "$production/.env"
chmod 600 "$production/.env"
pm2 restart online-exam-cbt-backend --update-env
sleep 3
CBT_BACKEND_DIR="$production" CBT_BACKEND_PORT=3001 node /root/cbt-db-migration/smoke.cjs
trap - ERR
echo 'CBT production backend now uses isolated local PostgreSQL 17/PostgREST.'
