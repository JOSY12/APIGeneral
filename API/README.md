# APIGeneral

Versiones exactas y límites de reproducción: [DEPENDENCIAS.md](DEPENDENCIAS.md).

La [portada pública](https://apigeneral.vercel.app) muestra el estado de la API y PostgreSQL por separado, las aplicaciones conectadas y 60 rutas con sus permisos. Consulta [disponibilidad y respaldos](DISPONIBILIDAD_Y_RESPALDOS.md) para la política de pausas de Supabase y la ubicación del respaldo completo privado en GitHub.

Demo de portafolio con Express, Clerk, PostgreSQL y Stripe test. Conserva las rutas /sena y /fastcheckout.

Se mantiene la aplicación actual de Clerk y los proyectos actuales de Vercel. La guía de actualización está en [PREPARACION_DESPLIEGUE.md](PREPARACION_DESPLIEGUE.md); otra aplicación de autenticación o infraestructura de ensayo adicional son opcionales.

## Probar en local

Requisitos: Node 26.13.1 LTS, npm 11.21.2 y Docker con motor Linux. Desde API:

```powershell
npm ci --ignore-scripts
npm run local:setup
npm run dev
```

La API estará en http://localhost:3000. Comprueba /health, /ready y /sena/pu/productos.

La preparación genera una contraseña aleatoria y crea .env.local y .local/docker.env, ignorados por Git. No sobrescribe un .env.local ajeno a esta preparación. El .env original se conserva.

| Recurso                             | Uso                                                        |
| ----------------------------------- | ---------------------------------------------------------- |
| apigeneral_local en 127.0.0.1:55432 | Pruebas manuales con datos ficticios                       |
| apigeneral_test                     | Suite automática; sus fixtures se reinician                |
| .env.local                          | Conexión local y configuración de desarrollo               |
| .env                                | Valores de respaldo, incluidas las claves test disponibles |
| .env.example                        | Plantilla sin secretos                                     |

Prioridad: variables del proceso, después .env.local, después .env. DATABASE_URL prevalece sobre las variables heredadas de conexión. No uses docker compose down -v para parar si quieres conservar datos. El volumen antiguo postgres_docker_Data no se modifica.

### API en Docker

Después de local:setup:

```powershell
npm run docker:up
```

Ejecuta Node 26.13.1 con dependencias de producción y usuario sin privilegios. La imagen excluye archivos de secretos, .local y node_modules del host. No ejecutes otra API simultáneamente en el puerto 3000.

Para volver al servidor Node del host:

```powershell
docker compose --env-file .local/docker.env --profile api stop api
npm run dev
```

### Seleccionar las versiones en Windows

En este PC ya están disponibles Node y npm portables en `.local`. Antes de ejecutar npm en una terminal nueva, desde `API`:

```powershell
. ./scripts/use-local-toolchain.ps1
node --version
npm --version
```

El script verifica Node contra `.nvmrc` y npm contra `packageManager`, y cambia el PATH solo de esa terminal. No modifica el Node global ni instala paquetes. En otro equipo puedes usar tu gestor de versiones o descargar Node desde su proveedor. Para preparar las mismas carpetas portables, extrae el ZIP oficial de Node 26.13.1 para Windows x64 en `.local/runtime/node-v26.13.1-win-x64` y ejecuta `npm install --prefix .local/tooling --no-save --ignore-scripts npm@11.21.2`. Verifica el SHA-256 del ZIP con el manifiesto oficial antes de ejecutarlo.

## Verificar

```powershell
npm run check
npm run test:integration
npm audit
```

Integración comprueba hostname y nombre de base antes de tocar apigeneral_test. Usa PostgreSQL real y peticiones HTTP; Clerk/Stripe están simulados con firmas criptográficas y secretos ficticios. No crea cobros ni modifica cuentas en los proveedores.

Los proveedores/identidad de prueba se inyectan al construir createApp desde la suite. El servidor normal no acepta una cabecera de identidad ni tiene una variable que desactive autenticación.

Los IDs user_admin/user_buyer del seed son ficticios y **no sirven como tokens**. Para probar con una cuenta real de Clerk, inicia sesión en el frontend de pruebas y sincroniza su ID mediante el webhook firmado.

## Variables

| Variable                                 | Propósito                                 |
| ---------------------------------------- | ----------------------------------------- |
| CLERK_PUBLISHABLE_KEY / CLERK_SECRET_KEY | Entorno Clerk compartido con el frontend  |
| CLERK_WEBHOOK_SIGNING_SECRET             | Firma del destino /sena/clerk/webhook     |
| STRIPE_SECRET_KEY                        | Clave Stripe del entorno                  |
| STRIPE_WEBHOOK_SECRET                    | Firma del destino /sena/stripe/webhook    |
| STRIPE_REDIRECCION                       | Origen SENA para /u/compras y /u/carrito  |
| ALLOWED_ORIGINS o DEPLOY                 | Lista exacta de orígenes de los frontends |
| DATABASE_URL                             | Conexión PostgreSQL del servidor          |

El .env proporcionado usa Clerk/Stripe test. En esta sesión se configuraron sus secretos de webhook en .env.local desde los endpoints de pruebas correspondientes; no deben pegarse en chats ni Git. Un entorno nuevo necesita su propia CLERK_WEBHOOK_SIGNING_SECRET: sin ella el webhook devuelve 503.

Las pruebas automáticas no sustituyen login real, entregas desde los proveedores o un Checkout test completo. Para recibir callbacks en local hace falta un túnel explícito y registrar su URL en el entorno test del proveedor. local:setup no abre un túnel automáticamente.

Para esta sesión se autorizó y abrió un túnel de ngrok. Su URL se guarda en .local/tunnel.json y la inspección local está en http://127.0.0.1:4040. Solo funciona mientras Docker y el contenedor apigeneral-ngrok-local estén activos. Si su URL cambia, habrá que actualizar los endpoints de pruebas. Para cerrarlo: docker stop apigeneral-ngrok-local. El estado de las entregas verificadas está en [VERIFICACION_LOCAL.md](VERIFICACION_LOCAL.md).

Se conserva la versión de API Stripe 2024-04-10 del SDK anterior. Se procesan checkout.session.completed, async_payment_succeeded, expired y async_payment_failed; los eventos válidos no pertinentes no alteran compras.

## Permisos y compatibilidad

- El comprador opera sobre sus propios datos/pedidos.
- Administrar usuarios/productos/categorías y marcar enviado exige administrador=true en sena.atributos_usuarios.
- Los baneados quedan bloqueados en rutas privadas.
- El webhook firmado sincroniza public_metadata controlada por el servidor de Clerk.
- Los perfiles Clerk sin correo se sincronizan con email=NULL. Para comprar en SENA deben agregar un correo; la API responde 400 antes de reservar stock o llamar a Stripe si falta.
- /sena/pu/productos_admin mantiene su URL pero ahora exige privilegios.
- PUT perfil usa el ID de sesión y campos permitidos. DELETE anonimiza datos personales de la cuenta y conserva compras. La retención de direcciones históricas debe definirse según el negocio.

Fastcheckout **continúa público y sin cuenta**, con sus 28 productos independientes. Véase [CATALOGO.md](Fastcheckout/CATALOGO.md). Conserva el body y la URL como string JSON; ignora precios/imágenes aportados por el navegador.

## Compras y recuperación

SENA fija precios/dirección en un intento y reserva stock durante 35 minutos. Stripe recibe una clave de idempotencia estable. El cliente puede enviar Idempotency-Key para reintentar el mismo intento y debe usar una clave nueva para una compra nueva.

El webhook pagado registra compra, artículos, dirección, stock y notificación en una transacción. Las entregas repetidas no duplican efectos. La sesión vence antes de la reserva para dar margen a la entrega del evento.

Si el pago llega con conflicto de stock se conserva con requiere_revision=true; no se inventa inventario ni se hace un reembolso automático. Las compras antiguas parcialmente registradas se marcan para revisión sin descontar stock otra vez. El administrador debe resolver entrega o devolución.

```sql
SELECT sesion_id_compra, estado, requiere_revision
FROM sena.compras WHERE requiere_revision IS TRUE;
```

Errores transitorios responden 500 para permitir reintentos. No se confía en trabajos ejecutados después de contestar 200 para completar una compra.

Los límites están en PostgreSQL: SENA por usuario; Fastcheckout compartido por origen, no por visitante. Los buckets están hasheados. Se pueden limpiar periódicamente los vencidos:

```sql
DELETE FROM sena.request_limits WHERE reinicia_en < now() - interval '1 day';
```

## Esquema y publicación

Esquema, restauración y límites: [database/README.md](database/README.md).

Las migraciones son explícitas: no corren en el arranque ni el build de Vercel. db:migrate solo admite bases locales dedicadas.

Antes de publicar sigue [ACTUALIZACION_LOCAL.md](ACTUALIZACION_LOCAL.md). La integración Git puede seguir haciendo push → Vercel una vez preparados secretos, permisos y migraciones. El CI usa Node 26.13.1 y PostgreSQL efímero, sin credenciales productivas.

El workflow por s? solo no bloquea un despliegue autom?tico de Vercel. Configura los checks obligatorios y la protecci?n de la rama antes de usarlo como barrera de publicaci?n.

Evidencias y l?mites de las pruebas: [VERIFICACION_LOCAL.md](VERIFICACION_LOCAL.md).

## Mantenimiento de las integraciones

PostgreSQL recibe una consulta mínima diaria. Vercel ejecuta además una revisión privada semanal de PostgreSQL, Stripe, Clerk de SENA, Clerk de MisfitGames, Cloudinary y las webs de Techsells, Fastcheckout y MisfitGames. Las consultas son de lectura, con timeouts y resultados separados por servicio. El cron usa `CRON_SECRET` y la imagen pública existente definida en `CLOUDINARY_HEALTHCHECK_URL`. Consulta los horarios, operación manual y límites en [disponibilidad y respaldos](DISPONIBILIDAD_Y_RESPALDOS.md#revisión-semanal-de-las-integraciones). Los fallos se registran en Vercel; no hay notificaciones externas.

## MisfitGames

El módulo independiente del estudio está en [MisfitGames/](MisfitGames/README.md), junto a Sena y Fastcheckout. Implementa cuentas, preferencias, avisos, soporte, exportación y baja con Clerk dedicado y esquema propio. El esquema alojado y Clerk dedicado de desarrollo ya están preparados. Las capacidades se controlan explícitamente en Vercel y se anuncian en /misfitgames/public/config. La guía documenta contrato, privacidad, pruebas, bajas y mantenimiento independiente sin cambiar los horarios de los cron ni las claves de otras aplicaciones.
