# Portada, disponibilidad y respaldos

Actualizado el 2 de diciembre de 2026.

## Portada de APIGeneral

La raíz `/` muestra un panel neobrutalista oscuro, adaptable a móvil. Incluye las integraciones Techsells/Fastcheckout, 60 rutas HTTP agrupadas y buscables, filtros de autorización y copia de rutas. `/api/routes` ofrece la misma referencia en JSON. Los archivos de presentación viven en `public/dashboard`; el catálogo descriptivo, en `src/route-catalog.js`. Al añadir o cambiar una ruta, actualiza también su descripción y autorización en ese catálogo.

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

## Revisión semanal de las integraciones

Además del cron diario de PostgreSQL, Vercel llama a `GET /internal/services/check` los lunes a las 14:37 UTC / 09:37 de Colombia (`37 14 * * 1`). En Hobby la ejecución tiene precisión de una hora. Ambos cron se ejecutan en producción sin depender de este PC. Es una comprobación de bajo consumo con ocho servicios, no un servidor que permanezca ejecutándose continuamente.

| Servicio                                       | Comprobación                                                    | Efecto                                                                                                                     |
| ---------------------------------------------- | --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| PostgreSQL / Supabase                          | `SELECT 1` diario y en la revisión semanal                      | Comprueba la conexión y genera actividad de lectura.                                                                       |
| Stripe                                         | `GET /v1/balance` semanal con la clave ya utilizada por la API  | Comprueba acceso autenticado; descarta el saldo recibido. No crea Checkout, pagos ni reembolsos.                           |
| Clerk de SENA                                  | `GET /v1/users/count` semanal                                   | Comprueba acceso autenticado sin descargar perfiles, crear usuarios ni abrir sesiones. Descarta el conteo.                 |
| Clerk de MisfitGames                           | `GET /v1/users/count` semanal con `MISFIT_CLERK_SECRET_KEY`     | Comprueba la aplicación dedicada de desarrollo; no crea usuarios, sesiones ni envíos. Rechaza reutilizar la clave de SENA. |
| Cloudinary                                     | `HEAD` semanal a una imagen existente de la cuenta de Techsells | Comprueba que la imagen sigue disponible. No sube archivos ni verifica permisos de subida.                                 |
| Techsells, Fastcheckout y MisfitGames / Vercel | `HEAD /` semanal a los tres dominios publicados                 | Comprueba HTTP 200 y contenido HTML; no simula compras ni navegación autenticada.                                          |

La ruta semanal exige `Authorization: Bearer CRON_SECRET` y devuelve 401 ante un secreto incorrecto o ausente. Si el servidor no tiene el secreto configurado devuelve 503 sin consultar proveedores. El secreto se configura como variable de tipo Secret en Vercel, solo para producción; Vercel lo añade automáticamente al ejecutar el cron. La URL de Cloudinary se configura mediante `CLOUDINARY_HEALTHCHECK_URL` y solo acepta imágenes HTTPS de `res.cloudinary.com` sin credenciales ni parámetros.

Los chequeos HTTP corren en paralelo, con un límite de ocho segundos por petición y sin seguir redirecciones. PostgreSQL conserva además los timeouts del pool. El fallo de un proveedor no evita comprobar los demás. La respuesta privada muestra `ok` por servicio, o un código genérico de error; responde 503 si alguno falla. El evento `service_maintenance` aparece en los logs de Vercel, como error cuando el estado es `degraded`. No se registran claves, saldos, conteos ni datos de usuarios.

Para ejecutar una revisión manual, utiliza **Run** en Cron Jobs del proyecto de Vercel. Revisa después el evento `service_maintenance` y los estados individuales. El cron no tiene reintentos automáticos ni notificaciones externas. La retención de logs depende del plan; una revisión semanal no detecta de inmediato una caída entre ejecuciones.

Supabase documenta pausas por poca actividad. Para Stripe, Clerk y Cloudinary estas peticiones comprueban disponibilidad y credenciales; no se consideran una garantía contra cierre de cuenta, revocación de claves o cambios de condiciones. No validan los webhooks, el login completo ni un pago real. El túnel ngrok es una herramienta local temporal y no forma parte del mantenimiento de producción.

Referencias: [consulta de Stripe](https://docs.stripe.com/api/balance/balance_retrieve), [consulta de Clerk](https://clerk.com/docs/reference/backend/user/get-count) y [autenticación de Cron Jobs](https://vercel.com/docs/cron-jobs/manage-cron-jobs#securing-cron-jobs).

## Comprobaciones de este cambio

- Formato y lint correctos; 5 pruebas unitarias y 25 de integración aprobadas.
- Regresión específica: base inaccesible, portada/recursos/documentación y `/health` disponibles, `/ready` y rutas de datos con 503, sin divulgar datos de conexión.
- Chrome local: estados reales, 47 rutas, filtros de firmas, búsqueda, resultado vacío, restablecimiento y vistas de escritorio/móvil sin desbordamiento ni excepciones JavaScript.
- Restauración y lectura remota de los respaldos privados comprobadas.

## MisfitGames

El catálogo incluye MisfitGames, con capacidades desactivadas por defecto. Reutiliza el pool PostgreSQL del servidor y añade su esquema privado; la consulta diaria sigue comprobando esa misma conexión. La comprobación semanal existente incluye su aplicación Clerk dedicada y su portada. Los horarios de los cron se conservan. Su autenticación exige una aplicación Clerk dedicada y se habilita siguiendo [su guía](MisfitGames/README.md).
