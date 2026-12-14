#!/usr/bin/env bash
set -euo pipefail
umask 077
base=/var/lib/online-exam-cbt-db
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
db="$base/backups/database-$stamp.dump"
images="$base/backups/images-$stamp.tar.gz"
tmp="$db.tmp"
trap 'rm -f "$tmp"' EXIT
podman exec online-exam-cbt-postgres pg_dump -U postgres -d cbt_exam -Fc > "$tmp"
podman cp "$tmp" online-exam-cbt-postgres:/tmp/backup-check.dump
podman exec online-exam-cbt-postgres pg_restore -l /tmp/backup-check.dump >/dev/null
mv "$tmp" "$db"
tar -C "$base" -czf "$images" images
find "$base/backups" -maxdepth 1 -type f \( -name 'database-*.dump' -o -name 'images-*.tar.gz' \) -mtime +30 -delete
echo "Backup CBT ready: $stamp"
