#!/usr/bin/env bash
set -euo pipefail
backup="${1:?Provide CBT backup path}"
test -f "$backup"
name="cbt_exam_restore_$(date -u +%Y%m%dT%H%M%SZ)"
base=/var/lib/online-exam-cbt-db
podman exec online-exam-cbt-postgres createdb -U postgres "$name"
podman cp "$backup" online-exam-cbt-postgres:/tmp/backup-restore.dump
podman exec online-exam-cbt-postgres pg_restore -l /tmp/backup-restore.dump | sed '/ SCHEMA - public /d' > "$base/backup-restore.list"
podman cp "$base/backup-restore.list" online-exam-cbt-postgres:/tmp/backup-restore.list
podman exec online-exam-cbt-postgres pg_restore -L /tmp/backup-restore.list --no-owner --no-acl --exit-on-error -U postgres -d "$name" /tmp/backup-restore.dump
podman exec online-exam-cbt-postgres psql -X -U postgres -d cbt_exam -At -f /tmp/counts.sql > "$base/backup-source-counts.txt"
podman exec online-exam-cbt-postgres psql -X -U postgres -d "$name" -At -f /tmp/counts.sql > "$base/backup-restored-counts.txt"
diff -u "$base/backup-source-counts.txt" "$base/backup-restored-counts.txt"
echo "CBT backup restored into $name; all public table counts match."
