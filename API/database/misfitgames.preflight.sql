-- Read-only checks before reviewing any hosted migration.
SELECT current_user, rolname, rolsuper, rolbypassrls FROM pg_roles WHERE rolname=current_user;
SELECT current_database(), current_setting('server_version'), to_regnamespace('misfitgames') AS existing_schema;
SELECT nspname, has_schema_privilege(current_user,oid,'CREATE') AS server_can_create FROM pg_namespace WHERE nspname='public';
SELECT version,name FROM supabase_migrations.schema_migrations ORDER BY version;
-- The six new tables must be owned by the intended server role (or have explicit server-only access).
-- Never grant browser roles USAGE/SELECT to resolve a server permission error.
