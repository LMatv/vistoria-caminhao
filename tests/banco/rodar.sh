#!/usr/bin/env bash
# Sobe um Postgres temporário, aplica a migration e roda os testes de segurança (RLS).
set -euo pipefail
cd "$(dirname "$0")/../.."
BIN=$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)
DIR=$(mktemp -d); PORTA=55432
# O Postgres não roda como root: se for root, usa o usuário "postgres".
COMO=(); if [ "$(id -u)" = 0 ]; then chown postgres "$DIR"; COMO=(runuser -u postgres --); fi
trap '"${COMO[@]}" "$BIN/pg_ctl" -D "$DIR" stop -m fast >/dev/null 2>&1 || true; rm -rf "$DIR"' EXIT
"${COMO[@]}" "$BIN/initdb" -D "$DIR" -U postgres -E UTF8 --locale=C.UTF-8 >/dev/null 2>&1
"${COMO[@]}" "$BIN/pg_ctl" -D "$DIR" -o "-p $PORTA -k $DIR -c listen_addresses=''" -l "$DIR/log" start >/dev/null
P="psql -q -h $DIR -p $PORTA -U postgres -d postgres -v ON_ERROR_STOP=1"
$P -f tests/banco/stub-supabase.sql
for m in supabase/migrations/*.sql; do $P -f "$m"; done
$P -f tests/banco/rls.sql 2>&1 | sed 's/^psql:[^ ]* NOTICE:  /  /'
