#!/bin/sh
# Starts a throwaway Postgres, runs the account tests, and removes it. Pass e2e to run the browser tests instead.
set -e
BIN=${PGBIN:-/usr/lib/postgresql/16/bin}; D=$(mktemp -d); run() { if [ "$(id -u)" = 0 ]; then chown postgres "$D"; su postgres -s /bin/sh -c "$1"; else sh -c "$1"; fi; }
run "$BIN/initdb -D $D/db -A trust -U postgres >/dev/null && $BIN/pg_ctl -D $D/db -o '-p 54397 -k $D -c listen_addresses=127.0.0.1' -w start >/dev/null"
trap 'run "$BIN/pg_ctl -D $D/db -m immediate stop >/dev/null"; rm -rf "$D"' EXIT INT TERM
export PG=postgres://postgres@127.0.0.1:54397/postgres
cd "$(dirname "$0")/.."
node supabase/${1:-test}.mjs
