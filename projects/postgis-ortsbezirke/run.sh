#!/usr/bin/env bash
# PostGIS 미니 프로젝트 실행. 전제: psql PATH + PostGIS 설치.
set -e
DB="${1:-postgis_demo}"
createdb "$DB" 2>/dev/null || true
psql -d "$DB" -f "$(dirname "$0")/schema.sql"
psql -d "$DB" -f "$(dirname "$0")/queries.sql"
