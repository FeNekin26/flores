#!/usr/bin/env bash
# Levanta un PostgreSQL 16 local en .pgtest/ (puerto 54329), recrea flores_test
# y aplica el shim de auth y las migraciones. Idempotente.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PGBIN="${PGBIN:-/usr/lib/postgresql/16/bin}"
DATA="$ROOT/.pgtest"
PORT=54329
DB=flores_test

if [ "$(id -u)" = "0" ]; then
  RUN() { runuser -u postgres -- "$@"; }
  mkdir -p "$DATA"
  chown postgres:postgres "$DATA"
  # postgres debe poder recorrer la ruta del proyecto
  chmod o+x "$ROOT" "$(dirname "$ROOT")" 2>/dev/null || true
else
  RUN() { "$@"; }
  mkdir -p "$DATA"
fi

if [ ! -f "$DATA/PG_VERSION" ]; then
  RUN "$PGBIN/initdb" -D "$DATA" -U postgres --auth=trust -E UTF8 >/dev/null
fi

if ! RUN "$PGBIN/pg_ctl" -D "$DATA" status >/dev/null 2>&1; then
  RUN "$PGBIN/pg_ctl" -D "$DATA" -l "$DATA/server.log" -w \
    -o "-p $PORT -k /tmp -c listen_addresses=localhost -c fsync=off" start >/dev/null
fi

PSQL=(psql -h localhost -p "$PORT" -U postgres -v ON_ERROR_STOP=1 -q)
"${PSQL[@]}" -d postgres -c "drop database if exists $DB with (force)" -c "create database $DB"
"${PSQL[@]}" -d "$DB" -f "$ROOT/supabase/tests/shim_auth.sql"
for f in "$ROOT"/supabase/migrations/*.sql; do
  [ -e "$f" ] || continue
  "${PSQL[@]}" -d "$DB" -f "$f"
done
echo "flores_test lista en postgres://postgres@localhost:$PORT/$DB"
