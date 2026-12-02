# Portada, disponibilidad y respaldos

Actualizado el 2 de diciembre de 2026.

## Portada de APIGeneral

La raíz `/` muestra un panel neobrutalista oscuro, adaptable a móvil. Incluye las integraciones Techsells/Fastcheckout, 46 rutas HTTP agrupadas y buscables, filtros de autorización y copia de rutas. `/api/routes` ofrece la misma referencia en JSON. Los archivos de presentación viven en `public/dashboard`; el catálogo descriptivo, en `src/route-catalog.js`. Al añadir o cambiar una ruta, actualiza también su descripción y autorización en ese catálogo.

Las rutas de cuentas usan Clerk; las de administración añaden comprobaciones de permisos en PostgreSQL. Los webhooks utilizan firmas de Clerk/Svix o Stripe, no sesiones de usuario. Fastcheckout conserva su compra anónima. Supabase Auth no se utiliza para iniciar sesión en estas aplicaciones.

La portada, sus recursos, `/api/routes` y `/health` se sirven antes de la autenticación y sin consultar PostgreSQL. El estado de la base se obtiene por separado desde `/ready`. Los estados se consultan al abrir el panel y al pulsar Actualizar; el navegador no hace sondeo continuo. Vercel ejecuta además una comprobación diaria independiente de PostgreSQL.

Los errores reconocidos de conexión temporal se traducen a HTTP 503 con `Retry-After: 30` y un mensaje sin detalles internos. Las validaciones, permisos y conflictos de negocio mantienen sus respuestas anteriores. Esto permite que la API siga respondiendo e informa de la indisponibilidad; no permite leer o escribir datos en una base pausada.

## Dónde están los datos

- En Supabase: proyecto **basededatos** (`slarrarqmrctpdctgljs`), [Table Editor](https://supabase.com/dashboard/project/slarrarqmrctpdctgljs/editor). Selecciona el esquema **sena**; mirar únicamente `public` no muestra las tablas de la tienda. La aplicación tiene 21 tablas en `sena` y una vista de compras en `public`.
- En el repositorio público: [database/](database/README.md) contiene el esquema original sin datos, el diagrama y la versión portable. Las cuatro migraciones posteriores están en [supabase/migrations/](supabase/migrations). La línea base original conserva sus 15 tablas iniciales; las migraciones documentan la evolución hasta las 21 actuales.
- Con datos, en GitHub: [JOSY12/APIGeneral-backups](https://github.com/JOSY12/APIGeneral-backups), **repositorio privado** del propietario. Contiene el respaldo anterior a las migraciones y un snapshot actualizado, sus variantes para restaurar, hashes SHA-256 y guía de recuperación.
- En este PC: `API/.local/backups/`. Esta carpeta sigue ignorada en el repositorio público.

El snapshot actualizado se restauró y comprobó en un PostgreSQL 15 desechable: 21 tablas de la aplicación, 21 con RLS, 44 productos y 2 pedidos. La prueba fue local y no modificó Supabase. Los cuatro archivos SQL guardados en GitHub se volvieron a leer y sus hashes coincidieron con los de las copias locales. `.gitattributes` del repositorio privado preserva sus bytes al clonar en Windows.

Son instantáneas manuales: los cambios posteriores requieren un respaldo nuevo. Los SQL incluyen `sena/public`, no los esquemas internos de Supabase, archivos de buckets ni secretos o configuración de Clerk/Stripe/Vercel. Después de formatear, recupera el repositorio privado desde tu cuenta de GitHub y sigue su README. Las cuentas de Clerk y las credenciales de los proveedores se conservan y administran en esos servicios.

Los volcados originales permanecen intactos. La variante `.restore.sql` solo tolera que `public` ya exista mediante `CREATE SCHEMA IF NOT EXISTS public`; no altera tablas ni filas. Restaura siempre en un destino vacío y revisado, nunca encima de una base en uso.

## Pausas por inactividad

Supabase puede pausar proyectos gratuitos con poca actividad durante una semana. Su documentación indica que los planes de pago no se pausan por inactividad. [Política oficial de pausas](https://supabase.com/docs/guides/platform/free-project-pausing).

El 2 de diciembre se reactivó el proyecto pausado y se confirmó ACTIVE_HEALTHY, una consulta SQL correcta, 21 tablas de la aplicación y las cuatro migraciones registradas. El endpoint publicado `/ready` respondió 200 con status=ok y sin caché. Una petición a una base que ya está pausada no la reactiva por sí sola.

`vercel.json` configura un cron diario a `/ready`, con expresión `17 13 * * *`: 13:17 UTC / 08:17 de Colombia. En Hobby la ejecución puede ocurrir dentro de la hora prevista. Se activa únicamente cuando esa configuración se despliega en producción; no depende de este PC, GitHub Actions ni visitas al frontend.

La petición ejecuta `SELECT 1` sin caché y comprueba la conexión real. No escribe datos, utiliza las credenciales del servidor y devuelve 503 si PostgreSQL no responde. Los resultados se consultan en los logs y Cron Jobs del proyecto de Vercel. El cron no reintenta automáticamente ni envía notificaciones externas; un fallo requiere revisar esos registros y el estado de Supabase.

Supabase evalúa la actividad de los últimos siete días. Esta consulta diaria busca reducir las pausas por poca actividad y detectar caídas; no garantiza que el proveedor nunca pause el proyecto. Mantén las alertas del proveedor. Si necesitas excluir la pausa por inactividad, Supabase indica contratar un plan de pago. Se conserva el plan actual.

Fuentes: [pausas de Supabase](https://supabase.com/docs/guides/platform/free-project-pausing), [configuración de Cron Jobs](https://vercel.com/docs/cron-jobs/quickstart) y [límites de Hobby](https://vercel.com/docs/cron-jobs/usage-and-pricing).

Al compartir PostgreSQL, Techsells y las operaciones de Fastcheckout que consultan esa base comparten también su disponibilidad. Para independencia total necesitarían bases separadas; trasladarlas a otra API con la misma base no elimina esa dependencia. Los archivos del frontend pueden seguir cargando mientras las operaciones que necesitan datos devuelven un error controlado.

## Comprobaciones de este cambio

- Formato y lint correctos; 5 pruebas unitarias y 25 de integración aprobadas.
- Regresión específica: base inaccesible, portada/recursos/documentación y `/health` disponibles, `/ready` y rutas de datos con 503, sin divulgar datos de conexión.
- Chrome local: estados reales, 46 rutas, filtros de firmas, búsqueda, resultado vacío, restablecimiento y vistas de escritorio/móvil sin desbordamiento ni excepciones JavaScript.
- Restauración y lectura remota de los respaldos privados comprobadas.
