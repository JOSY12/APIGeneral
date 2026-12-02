> Verificación del 2 de diciembre de 2026: Node 26.13.1 y npm 11.21.2 seleccionados con `scripts/use-local-toolchain.ps1`; formato, lint, 5 pruebas unitarias y 25 de integración PostgreSQL aprobados. `npm audit` devuelve cero vulnerabilidades tras fijar cross-spawn 7.1.0. PostgreSQL local está levantado. Supabase fue reactivado, las cuatro migraciones coinciden y `/ready` publicado devuelve 200. El cron diario está configurado en `vercel.json` y se activa al publicar en producción. Sigue pendiente aplicar los parches del PostgreSQL administrado desde Supabase; la revisión de Cloudinary depende de la configuración de esa cuenta y del frontend. Las secciones siguientes conservan las evidencias históricas de noviembre.
> Cierre de publicación, 12 de noviembre de 2026: ambos repositorios están publicados en GitHub y desplegados en Vercel. Pasaron la navegación pública y 14 comprobaciones autenticadas de la demo. Los fixtures se limpiaron. Estado vigente y alcance exacto: [PREPARACION_DESPLIEGUE.md](PREPARACION_DESPLIEGUE.md). Las secciones siguientes conservan resultados e hitos anteriores.

# Verificación local

Actualizado: 12 de noviembre de 2026. Solo datos ficticios y ejemplos de proveedor en las bases locales; Supabase se consultó en lectura.

Actualización posterior: con aprobación expresa se respaldó sena/public con datos y se aplicaron las cuatro migraciones alojadas. Pasaron 33 comprobaciones de roles reales, incluida la prueba de envío y el borrado de fixtures. El autor marcó el pedido como recibido y se verificó su estado enviado/recibido y una única notificación. Todos los fixtures temporales quedaron retirados. La revisión final mantuvo 29/29 pruebas de API y 44/44 de frontend. Estado de publicación en PREPARACION_DESPLIEGUE.md.

| Comprobación                                                 | Resultado                                                   |
| ------------------------------------------------------------ | ----------------------------------------------------------- |
| Pruebas unitarias                                            | 4/4                                                         |
| Integración HTTP + PostgreSQL real                           | 25/25                                                       |
| Suite combinada en Linux con Node 24                         | 29/29                                                       |
| Ejemplo user.created enviado desde Clerk por el túnel        | 200; usuario, carrito y permisos guardados en la base local |
| Claves foráneas RESTRICT, ampliación del caso de compras     | Verificado en Node 24                                       |
| Lint                                                         | Sin variables indefinidas ni variables/imports sin uso      |
| Audit completo tras actualizar herramientas                  | 0 vulnerabilidades                                          |
| Audit de producción                                          | 0 vulnerabilidades                                          |
| Build limpio Docker con npm ci --omit=dev                    | Correcto                                                    |
| Runtime observado de la imagen                               | Node 24.22.3                                                |
| Usuario del contenedor                                       | UID 1000                                                    |
| .env, .local y MercadoPago.txt en la imagen                  | Ausentes                                                    |
| SHA-256 del volcado original                                 | Coincide con el manifiesto                                  |
| Estructura exportada/restaurada                              | 15 tablas y 15 vistas originales, más migraciones locales   |
| Archivos nuevos/modificados comparados con secretos del .env | Sin coincidencias                                           |

## Peticiones al servidor real de Docker

| Petición                        | Respuesta                           |
| ------------------------------- | ----------------------------------- |
| GET /                           | 200                                 |
| GET /health                     | 200, status=ok                      |
| GET /ready                      | 200, conexión PostgreSQL disponible |
| GET /sena/pu/productos          | 200, catálogo ficticio local        |
| GET /sena/u/usuarios sin sesión | 401 JSON                            |

Servidor: http://localhost:3000. Base manual apigeneral_local, base automática apigeneral_test.

La suite cubre roles/propiedad, SQL con apóstrofos, validación, rollback de productos, direcciones, carrito, favoritos concurrentes, Checkout idempotente, reserva de la última unidad, firmas con secretos ficticios, fallos intermedios y reintentos de pago, concurrencia de webhooks, expiración, conflictos de stock, importes incoherentes, sesiones anteriores, bajas de perfil, RLS y Fastcheckout anónimo con precios manipulados.

Los errores registrados al ejecutar casos de fallo son esperados: prueban el rollback y los rechazos, no indican un fallo de la suite.

## Límites de la prueba inicial (histórico)

El recorrido público de Techsells se comprobó en Chrome. El usuario completó registro, acciones privadas y una compra con Stripe test: se contrastaron cuenta, sesión pagada, evento, entrega HTTP y datos locales. Después pasaron 27 comprobaciones con administrador/segundo comprador y sesiones reales de Clerk. La limpieza de fixtures y la publicación/verificación se completaron después, según PREPARACION_DESPLIEGUE.md y DEPENDENCIAS.md. Esto no constituye una prueba de carga o una garantía de ausencia de todo fallo.

Los secretos de webhook del túnel se configuraron en .env.local. Los pendientes y el procedimiento de publicación están en [ACTUALIZACION_LOCAL.md](ACTUALIZACION_LOCAL.md).

## Avance del 12 de noviembre de 2026

- Se abrió un túnel HTTPS de ngrok con autorización expresa y la credencial local existente.
- La ruta pública /ready respondió 200 y /sena/u/usuarios sin sesión respondió 401.
- Se creó un endpoint adicional de Stripe en modo test para ese túnel, sin modificar los existentes ni crear pagos.
- Su secreto se guardó en .env.local y se recargó el contenedor. Una prueba firmada de diagnóstico atravesó el túnel y devolvió 200. Eso valida transporte y firma; no equivale a una entrega originada por Stripe ni a una compra completada.
- Se configuró el Signing Secret de Clerk del endpoint de pruebas y se recargó la API. Diagnósticos firmados localmente verificaron altas, duplicados, actualizaciones, bajas y rechazo de firmas falsas a través del túnel; los usuarios de diagnóstico se eliminaron de la base local al finalizar.
- El ejemplo user.created enviado desde el dashboard llegó con firma válida y email_addresses vacío. Inicialmente devolvió 500 porque se exigía correo. Se añadió una migración local que permite email=NULL, sincronización sin correo y validación del correo antes de comprar. Dos regresiones cubren estos casos, incluyendo alta de varios perfiles sin correo, duplicados, incorporación posterior de correo y ausencia de reservas/llamadas Stripe cuando falta contacto.
- Tras reconstruir Docker, el diagnóstico firmado del perfil sin correo respondió 200 a través del túnel y se comprobó su persistencia, duplicado, actualización con correo y baja.
- El nuevo ejemplo user.created enviado por el usuario desde Clerk recibió 200 y se registró a las 14:02:58 UTC (09:02:58 de Colombia). Se relacionó la petición capturada en ngrok con el mismo evento en PostgreSQL: firma aceptada, usuario sin correo guardado con email=NULL, carrito creado, permisos de comprador sin administrador, estado de sincronización y una sola notificación de bienvenida. Evidencia resumida sin datos personales en .local/clerk-provider-verification.json. Esto confirma una entrega de ejemplo originada por Clerk; todavía no acredita el inicio de sesión de un usuario en el frontend.

La revisión posterior del frontend añadió una regresión y amplió la de compras: las 29 pruebas de API incluyen ahora lectura de pedidos por administrador, rechazo entre compradores, recepción exclusiva del propietario y campos del listado administrativo. Véase [REVISION_INTEGRACION_FRONTEND.md](REVISION_INTEGRACION_FRONTEND.md).

## Cuenta de pruebas y preparación de Checkout

El proyecto es una demo de portafolio. Por preferencia del autor, se conserva la misma aplicación Clerk Development y Stripe test; no se exige otro entorno de autenticación. Los eventos compartidos pueden copiar perfiles de prueba al sitio publicado, por lo que se identifican y limpian los usuarios temporales. Véase PREPARACION_DESPLIEGUE.md para el estado vigente.

Tras las acciones del usuario se confirmó una cuenta real de Clerk Development con perfil local sincronizado, correo y permisos de comprador activo. Se verificaron una dirección predeterminada, un favorito y una unidad en el carrito por USD 20, con stock disponible. No había intentos de checkout ni compras de esa cuenta al verificarla. Stripe está en modo test, el endpoint de callback está habilitado y apunta al túnel activo, cuyo /ready respondió 200. Evidencia de solo conteos/estados, sin datos personales: .local/real-user-precheckout-verification.json.

## Pago de prueba verificado

El usuario completó el pago desde el frontend. La verificación del 12 de noviembre a las 14:42:19 UTC confirmó: Stripe test complete/paid, USD 20; evento checkout.session.completed y entrega real HTTP 200; una compra local exitosa sin revisión; importe, referencia de pago, artículos y snapshot de dirección coincidentes; intento completado y reserva consumida. El producto tiene stock 9 tras comprar una unidad. El carrito está vacío y se conservan el favorito y la dirección predeterminada. Hay una notificación de compra y una fila en historial/detalle. Evidencia resumida sin datos personales: .local/real-payment-verification.json. Solo se consultaron Stripe y PostgreSQL para esta comprobación, sin crear otro cobro.
