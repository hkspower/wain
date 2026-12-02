#!/bin/sh
# Least-privilege roles for the gulf database. Run by the db-roles one-shot
# service in docker-compose.backend.yml on every `up`, as the bootstrap
# superuser (gulf_admin), which nothing else uses. Idempotent.
#
#   gulf_app     the hub. LOGIN only: no SUPERUSER, CREATEDB, CREATEROLE,
#                REPLICATION or BYPASSRLS. Owns schema "gulf" and nothing
#                else; its search_path is gulf, so the migrations create
#                their tables there.
#   gulf_backup  pg_dump. Read-only (pg_read_all_data), nothing else.
#
# Passwords are read from the secret files by psql itself (\set with a
# backtick), so they never appear on a command line or in a log line.
set -eu
export PGHOST="${PGHOST:-db}" PGUSER="${PGUSER:-gulf_admin}" PGDATABASE="${PGDATABASE:-gulf}"
PGPASSWORD="$(cat /run/gulf-admin/db_password)"
export PGPASSWORD
psql -v ON_ERROR_STOP=1 -q <<'SQL'
\set app_pw `cat /run/gulf-app/app_password`
\set bk_pw `cat /run/gulf-backup/backup_password`
SELECT 'CREATE ROLE gulf_app LOGIN' WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'gulf_app') \gexec
SELECT 'CREATE ROLE gulf_backup LOGIN' WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'gulf_backup') \gexec
ALTER ROLE gulf_app WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT PASSWORD :'app_pw';
ALTER ROLE gulf_backup WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD :'bk_pw';
GRANT pg_read_all_data TO gulf_backup;
REVOKE ALL ON DATABASE gulf FROM PUBLIC;
GRANT CONNECT, TEMPORARY ON DATABASE gulf TO gulf_app;
GRANT CONNECT ON DATABASE gulf TO gulf_backup;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
CREATE SCHEMA IF NOT EXISTS gulf AUTHORIZATION gulf_app;
ALTER SCHEMA gulf OWNER TO gulf_app;
ALTER ROLE gulf_app IN DATABASE gulf SET search_path = gulf;
ALTER ROLE gulf_backup IN DATABASE gulf SET search_path = gulf;
SQL
echo "db-roles: roles and schema are in place"
