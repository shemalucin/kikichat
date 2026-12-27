#!/bin/sh
# Applies every migration to a throwaway database. Run as a Postgres superuser: sh run.sh [dbname]
set -e
cd "$(dirname "$0")"
DB=${1:-rab_test}
dropdb --if-exists "$DB"; createdb "$DB"
psql -q -v ON_ERROR_STOP=1 -d "$DB" -f supabase_stub.sql
for f in $(ls ../migrations/*.sql | LC_ALL=C sort); do
  psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "$f" >/dev/null || { echo "FAILED: $f"; exit 1; }
done
echo "All migrations applied."
