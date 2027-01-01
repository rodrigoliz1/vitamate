#!/bin/sh
# Levanta un Postgres temporal con todas las migraciones. Datos ficticios; se borra con: sh supabase/local/start.sh borrar
set -eu
export LC_ALL=en_US.UTF-8
here="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
bin="${PG_BIN:-/opt/homebrew/opt/postgresql@18/bin}"
data="$here/.data"
export PGPORT="${PGPORT:-54329}" PGHOST=localhost PGUSER=postgres PSQL="$bin/psql"
if [ "${1:-}" = borrar ]; then "$bin/pg_ctl" -D "$data" -m fast stop || true; rm -rf "$data"; exit 0; fi
[ -d "$data" ] || "$bin/initdb" -D "$data" -U postgres -E UTF8 --auth=trust >/dev/null
"$bin/pg_ctl" -D "$data" status >/dev/null 2>&1 || "$bin/pg_ctl" -D "$data" -w -l "$data/log" -o "-p $PGPORT -c unix_socket_directories='' -c listen_addresses=127.0.0.1" start >/dev/null
if ! "$PSQL" -d vita -Atc 'select 1' >/dev/null 2>&1; then
  "$bin/createdb" vita
  "$PSQL" -q -d vita -v ON_ERROR_STOP=1 -f "$here/stubs.sql" 2>/dev/null
  for file in "$here"/../migrations/*.sql; do PGOPTIONS='-c client_min_messages=error' "$PSQL" -q -d vita -v ON_ERROR_STOP=1 -f "$file" >/dev/null; done
fi
exec node "$here/server.mjs"
