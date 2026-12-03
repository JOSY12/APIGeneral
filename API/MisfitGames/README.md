# MisfitGames en APIGeneral

Contrato de origen: [APIGENERAL_HANDOFF.md](https://github.com/JOSY12/MisfitGames/blob/main/docs/APIGENERAL_HANDOFF.md).

Todo el código del estudio está en esta carpeta, al mismo nivel que Sena y Fastcheckout. El prefijo HTTP es /misfitgames y el esquema PostgreSQL es misfitgames. No necesita perfiles, compras, permisos ni carritos de SENA. No implementa pagos, rankings, logros o guardado de partidas.

## Archivos

| Archivo       | Responsabilidad                                                             |
| ------------- | --------------------------------------------------------------------------- |
| router.js     | Contrato HTTP, capacidades y coordinación de los datos propios.             |
| auth.js       | Clerk dedicado, JWT, sesiones revocadas y autenticación reciente.           |
| config.js     | Configuración propia, orígenes exactos y banderas desactivadas por defecto. |
| validation.js | Contratos estrictos, preferencias, texto plano, enlaces y cursores.         |
| store.js      | Transacciones, almacenamiento, cuotas y entrega interna de avisos.          |
| errors.js     | Errores propios sin tokens, contenido privado ni detalles SQL.              |

La migración está en [supabase/migrations](../supabase/migrations/20261203012005_misfitgames_accounts.sql) para utilizar el runner existente y sus checksums. Las pruebas están en [tests/integration](../tests/integration/misfitgames.test.js) para que las ejecute el CI actual. [Preflight](../database/misfitgames.preflight.sql) y [reversión](../database/misfitgames.rollback.sql) se conservan junto a las herramientas SQL compartidas.

El módulo usa una aplicación Clerk dedicada de desarrollo y un esquema PostgreSQL privado. Las capacidades se habilitan explícitamente mediante sus variables; los valores de la plantilla siguen desactivados por defecto. No hay DDL en el arranque, build ni despliegue. El esquema alojado ya se aplicó de forma explícita y se verificaron sus seis tablas, propietario y RLS.

## Autenticación y capacidades

Usar la aplicación Clerk exclusiva de MisfitGames seleccionada por el propietario: app_3Mwdolnf7PdtyIpecRDwASOTMD1. No crear otra aplicación ni ejecutar init en la API compartida. No reutilizar claves de Techsells ni enviar sus eventos al webhook de SENA. Las variables vacías y banderas están en .env.example:

- MISFIT_CLERK_PUBLISHABLE_KEY y MISFIT_CLERK_SECRET_KEY: aplicación dedicada y mismo entorno.
- MISFIT_ACCOUNTS_ENABLED, MISFIT_NOTIFICATIONS_ENABLED y MISFIT_SUPPORT_ENABLED: false por defecto; habilitación explícita después de verificar los requisitos.
- MISFIT_EMAIL_NOTIFICATIONS_ENABLED: reservado. El backend siempre anuncia el canal de correo como falso porque no hay entrega implementada.
- MISFIT_CLERK_WEBHOOK_SIGNING_SECRET: reservado. Esta entrega sincroniza al ejecutar /account/sync y no instala un webhook nuevo.
- MISFIT_ALLOWED_ORIGINS: orígenes exactos de previews aprobadas, separados por comas; no admite comodines.

El sitio https://misfitgames.vercel.app se admite solo para las rutas de este módulo. En desarrollo también se admiten http://127.0.0.1:5173 y http://localhost:5173. Los orígenes y verificadores de SENA permanecen separados. Un origen inválido, claves compartidas o entornos Clerk mezclados desactivan MisfitGames sin impedir arrancar las otras aplicaciones.

Las rutas privadas aceptan solo Authorization: Bearer con un token de sesión. Verifican firma, emisor derivado de la clave pública, caducidad, parte autorizada, categoría de sesión del SDK fijado y sesión activa consultada al proveedor. No se aceptan JWT de plantilla, cookies de otra app ni claims anidados como identidad. El propietario procede del sub superior verificado.

El sync exige correo principal verificado; obtiene perfil/email/avatar desde Clerk y conserva un nombre que el miembro haya personalizado. Los cambios de identidad y contraseña se realizan en Clerk. No se almacenan contraseñas ni se crea otro sistema de sesiones.

## Recursos y límites

/api/routes documenta las 13 rutas nuevas. Los datos privados llevan Cache-Control: no-store. El límite de cuerpo JSON es 32 KiB y los errores siguen el objeto error con code, message y requestId.

- Perfil: solo displayName, de 2 a 40 caracteres recortados y texto plano.
- Preferencias: documento completo y listas cerradas. Games se deduplica. Pedir notifications.email=true devuelve 409 EMAIL_CHANNEL_UNAVAILABLE sin escritura parcial.
- Avisos: cursor estable por fecha/UUID que conserva microsegundos; 25 por página, máximo 100; lectura idempotente y conteo propio.
- Soporte: asunto de 5 a 120 caracteres y mensaje de 20 a 5.000. Propietario, estado y fechas son del servidor. Las respuestas 201 corresponden a filas persistidas.
- Idempotency-Key: de 1 a 128 caracteres alfanuméricos, punto, guion, dos puntos o subrayado. La misma clave con otro cuerpo devuelve 409. Sin cabecera se deduplica el contenido exacto; una clave nueva permite abrir deliberadamente otro caso idéntico.
- Cuotas persistentes: 120 solicitudes autenticadas/minuto, 20 sync/minuto, 5 tickets nuevos/hora, 5 exportaciones/hora y 5 inicios de baja/hora. Los buckets están hasheados y los rechazos incluyen Retry-After. Los intentos autenticados fallidos también consumen la cuota general.

deliverNotification es una función interna del servidor; no hay ruta pública para publicar avisos. El llamante autorizado debe aportar un evento real y la capacidad habilitada. Se comprueba membresía, canal, categoría, juegos seguidos y consentimiento general. Cada destinatario/evento es único. El contenido ES/EN es texto plano y solo admite rutas internas conocidas.

No se crean promociones ficticias ni avisos de relleno. No se modifican los cron. La interfaz administrativa de publicación/respuestas, el correo y Web Push son fases posteriores; no se anuncian como servicios implementados.

## Exportación y eliminación

La exportación incluye únicamente perfil, preferencias, avisos y soporte propios, con versión y fecha. Las respuestas de soporte no revelan el autor interno. No se exportan tokens, claves ni datos de SENA/Fastcheckout.

La baja exige confirmación literal DELETE y autenticación reciente sin impersonación. El factor primario firmado de fva debe tener diez minutos o menos; si no existe fva se admite una sesión creada en ese intervalo y comprobada con Clerk. Emitir un JWT nuevo por refresco no equivale a volver a autenticar al usuario.

1. Se bloquea la membresía y se confirma la autorización reciente.
2. Se registra deleting antes de llamar a Clerk; se impiden el sync y las operaciones normales.
3. Se borra la identidad solo en la aplicación dedicada. Un 404 en un reintento indica que ya fue retirada.
4. Una transacción elimina perfil personal, preferencias, avisos, tickets/respuestas y cuotas. Queda el ID con estado deleted y fechas para impedir reactivaciones accidentales.
5. Se devuelve 204 solo después del commit final. Un reintento con token todavía verificable puede terminar una baja interrumpida.

Los fallos mantienen deleting y no anuncian éxito. Si Clerk ya retiró la identidad y su último token también venció, un operador debe comprobar el estado en esa aplicación y completar la limpieza desde el servidor. No hay una ruta pública de reparación ni un token universal.

Esta marca técnica de baja no sustituye una política de conservación aprobada. Antes de recoger datos reales, el propietario debe definir finalidades/plazos y privacidad propia del sitio, incluido soporte y las marcas. No se modifican las políticas de privacidad de los juegos ni se inventan plazos legales.

## Despliegue y activación

1. Ejecutar npm run check y npm run test:integration con Node/npm fijados. La suite usa bases locales guardadas, RSA efímero y proveedor ficticio inyectado solo al construir la app.
2. Revisar proyecto alojado, preflight, respaldo actualizado y rol PostgreSQL efectivo. La migración crea seis tablas con RLS y revoca acceso de PUBLIC, anon y authenticated. El rol servidor debe ser propietario autorizado o tener políticas/privilegios revisados.
3. Coordinar y autorizar expresamente la migración alojada concreta. El runner local sigue rechazando destinos remotos.
4. Publicar primero el backend con todas las capacidades falsas; comprobar /misfitgames/public/config y los servicios existentes.
5. Preparar Clerk dedicado y sus dominios/callbacks/partes autorizadas, variables de Vercel y privacidad de las cuentas. Verificar exportación y baja con cuentas reales de prueba autorizadas.
6. Habilitar solo capacidades listas y volver a desplegar. El correo continúa falso.
7. En el frontend, configurar la clave pública propia, URL y VITE_MISFIT_API_ENABLED=true únicamente después de lo anterior. Compilar y verificar español/inglés. Esta entrega no modifica la web ni sus políticas.

La aplicación Clerk fue seleccionada por el propietario y las claves se recuperaron mediante el CLI autenticado. La política propia de las cuentas se encuentra en /es/privacidad y /en/privacy del sitio. El alta pide autorización antes del formulario y conserva la versión declarada en Clerk. El flujo de verificación usa el router del sitio y mantiene esa autorización durante las recargas de la misma pestaña.

Las pruebas automatizadas cubren aislamiento entre apps/usuarios, JWT, correo, validación, preferencias, consentimiento, cursores, soporte, exportación, bajas con fallos intermedios y RLS. Las suites existentes de SENA/Fastcheckout, disponibilidad y mantenimiento también deben pasar. Estas pruebas no sustituyen el recorrido con Clerk dedicado real antes de activar cuentas públicas.

## Protección de las credenciales

Los archivos de entorno y `.clerk/` están ignorados por Git. El código público contiene solo la plantilla de nombres; las claves recuperables se conservan en el repositorio privado `JOSY12/APIGeneral-backups`, con entorno, destino y hashes en su manifiesto. El respaldo es manual y se actualiza al rotar las claves.

El CLI estándar escribe nombres `CLERK_*`: descargar a un archivo privado explícito y trasladar únicamente las claves de MisfitGames a `MISFIT_CLERK_*`. No ejecutar una descarga que reemplace `.env` o `.env.local` completos de APIGeneral. En el frontend publicar exclusivamente `VITE_CLERK_PUBLISHABLE_KEY`; nunca enviar el secreto al navegador. No respaldar sesiones de cuenta o archivos de reclamación del CLI.

Las claves de desarrollo se recuperaron para la aplicación seleccionada. El propietario decidió usar esa instancia; no se creó un entorno Clerk de producción. La API local conserva sus claves en `.local/misfitgames/backend.development.env` (ruta relativa a `APIGeneral/API`); iniciarla desde esa carpeta con `node --env-file=.local/misfitgames/backend.development.env index.js`. El frontend conserva solo su configuración pública en `MisfitGames/.env.local`.

Las copias recuperables corresponden a `configuration/misfitgames/` en el repositorio privado de respaldos. `.clerk/` y la sesión OAuth del CLI se excluyen del respaldo. Las banderas de cuentas se gestionan explícitamente en Vercel. El correo de notificaciones permanece desactivado.

La misma instancia Clerk de desarrollo está configurada en los proyectos Vercel de APIGeneral y MisfitGames. El secreto se guarda como Secret únicamente en el backend; la web recibe solo la clave pública. Las variables existentes de SENA permanecen separadas. Las claves de MisfitGames se reemplazaron durante la configuración y se verificó que la anterior ya no autoriza peticiones.

## Operación alojada y mantenimiento

El esquema se aplicó en el proyecto Supabase slarrarqmrctpdctgljs después de exportar una copia de su estructura, sin datos de usuarios. La versión alojada asignada por Supabase es 20261203034015; el archivo fuente local conserva 20261203012005. [La correspondencia](../database/misfitgames.hosted-migration.json) conserva el hash del archivo. Se mantienen ambos historiales: no volver a ejecutar el DDL alojado ni utilizar db push sin conciliar antes esa correspondencia. El runner local sigue rechazando bases remotas.

La revisión semanal existente /internal/services/check añade misfit_clerk y misfitgames. Consulta el conteo de usuarios con la clave dedicada, descarta el resultado y comprueba la portada. El horario semanal y el SELECT 1 diario de Supabase se conservan. Esto verifica actividad y disponibilidad; no garantiza que un proveedor no pueda suspender el servicio por otras causas.

El sync deshabilita la eliminación directa de identidad desde el Frontend API de Clerk. La baja del sitio usa exclusivamente DELETE /misfitgames/me para limpiar identidad y datos conjuntamente; la sección genérica de eliminación de Clerk se oculta en la pantalla de seguridad.
