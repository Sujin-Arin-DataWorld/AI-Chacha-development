#!/usr/bin/env bash
# 실제 PostgreSQL 로 6개 데모 실행. 전제: psql PATH + createdb 권한.
set -e
cd "$(dirname "$0")"
DB="${1:-dbadv}"
createdb "$DB" 2>/dev/null || true
for f in 01_explain_index 02_recursive 03_plpgsql_trigger 04_rls 05_partition 06_matview 07_concurrency; do
  echo "════════ $f ════════"; psql -d "$DB" -f "$f.sql"
done
