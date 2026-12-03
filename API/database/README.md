# Esquema de PostgreSQL

El respaldo completo **con datos** se conserva en [JOSY12/APIGeneral-backups](https://github.com/JOSY12/APIGeneral-backups), repositorio privado del propietario. Los archivos de esta carpeta pública son estructura y datos ficticios de desarrollo. Consulta [disponibilidad y respaldos](../DISPONIBILIDAD_Y_RESPALDOS.md) para ubicaciones, alcance y recuperación después de formatear.

## Archivos

- [schema.original.sql](schema.original.sql): volcado exacto de estructura de Supabase, sin filas, propietarios ni privilegios.
- [schema.sql](schema.sql): versión portable para importar; omite directivas exclusivas de psql y tolera que public ya exista.
- [export-manifest.json](export-manifest.json): fecha UTC, tamaño y SHA-256 del original.
- [schema-metadata.json](schema-metadata.json): columnas, tipos, claves y relaciones originales.
- [DIAGRAMA.md](DIAGRAMA.md): diagrama Mermaid de las 15 tablas originales.
- [preflight.sql](preflight.sql): comprobaciones agregadas antes de migrar.
- [seed.local.sql](seed.local.sql): datos ficticios e idempotentes, solo para desarrollo.
- [../supabase/migrations](../supabase/migrations): cambios posteriores, ordenados por fecha.

La fuente era PostgreSQL 15.8; pg_dump 15.19 produjo el volcado. Se guardaron 15 tablas y 15 vistas de sena/public. No había funciones ni triggers de la aplicación. No incluye auth/storage/realtime, archivos de Storage, configuración de proveedores ni contraseñas. **Es un respaldo de estructura, no una copia de los datos ni de todo Supabase.**

## Restaurar localmente

Desde API, con Docker Desktop iniciado:

```powershell
npm ci --ignore-scripts
npm run local:setup
```

Se restaura apigeneral_local, se aplican migraciones y se cargan fixtures. Se crea además apigeneral_test. No se borran volúmenes existentes ni se escribe en Supabase.

Para importar la línea base en otra base vacía de PostgreSQL 15 o posterior:

```text
psql --single-transaction --set ON_ERROR_STOP=1 --dbname "<conexión-destino>" --file database/schema.sql
```

Después aplica las migraciones una vez, en orden. El runner scripts/migrate.js rechaza destinos alojados: un administrador debe revisar explícitamente el proyecto antes de migrarlo. No importes la línea base encima de sus tablas existentes.

La versión portable solo ajusta las particularidades de importación indicadas. Si exportas después de actualizar Supabase, la nueva línea base ya contendrá objetos nuevos; no la combines con migraciones que ya incorpora.

## Seguridad

Esta aplicación autentica con Clerk y conecta desde el servidor con pg. Sus IDs son texto de Clerk; no se debe inventar una política auth.uid() = id como si usara Supabase Auth.

Las migraciones habilitan RLS y mantienen sena sin permisos de navegador. **El rol servidor debe ser el propietario autorizado o tener políticas/privilegios explícitos.** Comprueba el rol que usa Vercel antes de migrar allí.

La vista public.compras_usuario tenía SELECT para anon/authenticated y privilegios del propietario. La migración revoca esos permisos y activa security_invoker. En cambio, sena no daba USAGE a esos roles: no se afirma que todas sus tablas fueran públicas solo por no tener RLS.

Referencias: [vistas con privilegios del propietario](https://supabase.com/docs/guides/database/database-linter?lint=0010_security_definer_view), [exposición a anónimos](https://supabase.com/docs/guides/database/database-linter?lint=0026_pg_graphql_anon_table_exposed), [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security).

El asesor de Supabase también indicó parches pendientes de PostgreSQL. Actualizar ese servicio necesita un procedimiento separado, no un push de código. [Guía oficial](https://supabase.com/docs/guides/platform/upgrading).

## Historial y exportación

Las migraciones no eliminan datos para ocultar conflictos. Sustituyen dos claves foráneas CASCADE por RESTRICT para impedir que borrar un usuario/producto destruya compras históricas. Los datos antiguos incompatibles deben revisarse antes de aplicar.

El runner local registra checksums y rechaza modificar un archivo ya aplicado.

```powershell
npm run db:export
```

La exportación usa URL_BASEDEDATOS_POSTGRES o DATABASE_EXPORT_URL, proporciona credenciales mediante un archivo temporal privado, fuerza transacciones de lectura y lo elimina al terminar. Renueva los archivos del snapshot: revisa el diff y su correspondencia con las migraciones antes de versionarlos.

## Esquema MisfitGames

La migración 20261203012005_misfitgames_accounts.sql añade el esquema privado del estudio sin alterar SENA. Las bases locales lo reciben mediante el runner protegido; la migración alojada requiere revisión y autorización separadas. [La guía del módulo](../MisfitGames/README.md) detalla RLS, rol servidor, bajas y activación. Los SQL misfitgames.preflight.sql y misfitgames.rollback.sql permiten revisar el destino y una reversión que se niega a borrar un esquema con datos.
