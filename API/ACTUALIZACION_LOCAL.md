> Cierre de publicación, 12 de noviembre de 2026: ambos repositorios están publicados en GitHub y desplegados en Vercel. Pasaron la navegación pública y 14 comprobaciones autenticadas de la demo. Los fixtures se limpiaron. Estado vigente y alcance exacto: [PREPARACION_DESPLIEGUE.md](PREPARACION_DESPLIEGUE.md). Las secciones siguientes conservan resultados e hitos anteriores.

# Actualización local de APIGeneral

**Estado de publicación confirmado:** los commits están publicados y Vercel tiene el despliegue de producción listo. Las migraciones alojadas y la limpieza de fixtures se completaron en noviembre. La actualización de dependencias usa Node 26; consulta [DEPENDENCIAS.md](DEPENDENCIAS.md). El mantenimiento de disponibilidad se describe en [DISPONIBILIDAD_Y_RESPALDOS.md](DISPONIBILIDAD_Y_RESPALDOS.md). Las secciones siguientes conservan hitos históricos, incluidos pendientes que después se cerraron.

**Alcance actualizado:** demo de portafolio completamente funcional con Clerk Development y Stripe test. Se retiraron los requisitos de otra aplicación Clerk y de infraestructura adicional. Pasaron 33 comprobaciones de roles reales; los últimos fixtures ya se limpiaron. El autor confirmó la recepción del pedido, comprobada también en PostgreSQL. Los webhooks compartidos copiaron perfiles de prueba a Supabase, corrigiendo las afirmaciones previas de que no había cambios de datos alojados.

**Avance del 12 de noviembre:** pasaron 29 pruebas de API en Node 24, 44 de frontend y 27 comprobaciones con roles y sesiones reales. El usuario completó registro, dirección, favorito, carrito y una compra Stripe test por USD 20; se verificaron webhook 200, un pedido, stock 9 y carrito vacío. Se mantiene la configuración de demo compartida de Clerk. No hubo despliegue ni migración alojada, pero los webhooks existentes copiaron perfiles de prueba también a Supabase. Las últimas dos cuentas temporales y el producto/categoría locales requieren limpieza cuando se restablezca el revisor automático.

El informe de la raíz es una fotografía anterior a estos cambios. Este documento añade lo implementado y lo observado en el esquema real.

## Implementado

- Exportación estructural sin filas/credenciales, versión portable y diagrama.
- PostgreSQL local y base de pruebas separada; fixtures idempotentes y guardas contra URLs remotas.
- Configuración ordenada, pool limitado, timeouts y transacciones.
- App exportable para Vercel y arranque sin DDL.
- Privilegios administrativos, baneados y propiedad de pedidos.
- Firmas, idempotencia y tratamiento de eventos Clerk antiguos.
- SQL parametrizado, validación y errores sin detalles internos.
- Perfil, categorías, direcciones, carrito y variables indefinidas corregidos.
- Compras transaccionales, reservas, snapshots e idempotencia de Checkout.
- Paginación completa de artículos Stripe y sesiones antiguas compatibles.
- Historial protegido ante bajas de usuarios/productos; compras inciertas señaladas.
- Fastcheckout público compatible, con precios del catálogo servidor.
- CORS exacto, cabeceras de seguridad y límites de tamaño/checkout.
- Dependencias actualizadas sin imports/SDKs muertos.
- Docker Node 24 reproducible y sin secretos en la imagen.
- CI con PostgreSQL efímero y sin credenciales productivas.
- Eliminación de Uriel y del archivo de credenciales MercadoPago del árbol actual.

Eliminar credenciales no las revoca ni las borra del historial. Las vigentes deben rotarse por los canales del proveedor.

## Contratos de frontend

Se revisaron después los cambios locales de la otra sesión en Ts-React-Sena y se corrigieron diferencias de permisos, campos administrativos, correos nulos y rutas Clerk. El frontend está preparado para la prueba local; resultados y pasos en [REVISION_INTEGRACION_FRONTEND.md](REVISION_INTEGRACION_FRONTEND.md). La suite actual de API tiene 29 pruebas aprobadas.

Se leyeron JOSY12/FastCheckout y JOSY12/Ts-React-Sena sin modificarlos:

- Fastcheckout envía IDs numéricos de zapatos; se conserva su transformación original de precios y compra anónima.
- Techsells filtra categorías por nombre; Categorias[] sigue siendo texto.
- Se mantienen claves exitosas Productos, totalPaginas, Pagina, Perfil, rows y URLs Stripe como strings.
- Se acepta la ruta heredada de categorías que lleva un ':' literal.
- Los accesos administrativos indebidos ahora reciben 401/403 deliberadamente.

## Hallazgos adicionales

La vista public.compras_usuario tenía SELECT para anon/authenticated y privilegios del propietario. La corrección está en la migración; **producción sigue igual hasta aplicarla**. Sena no daba USAGE a esos roles, por lo que no se afirma que todas sus tablas fueran públicas al carecer de RLS.

El asesor indica parches pendientes del PostgreSQL administrado. La actualización del servicio requiere una operación separada de Supabase.

Los preflight agregados dieron cero conflictos en favoritos duplicados, direcciones predeterminadas duplicadas, stock inválido y cantidades de compra inválidas. Se deben repetir antes de migrar porque los datos pueden cambiar.

Las FK originales destruían compras/artículos al borrar usuarios/productos. Se preparó RESTRICT y la baja de usuario pasa a anonimización.

## Procedimiento histórico previo a la publicación (completado)

1. Limpiar los últimos fixtures temporales y revisar los cambios finales.
2. Configurar en Vercel la firma Clerk del endpoint publicado; la del túnel es diferente. Conservar Stripe test y la aplicación Clerk actual.
3. Comprobar preflight.sql y aplicar las migraciones revisadas a la base de la demo. El runner local rechaza destinos alojados; la API no modifica el esquema al arrancar.
4. Actualizar primero la API y después el frontend, conservar la integración Git de Vercel y verificar el sitio publicado. Revisar Root Directory=API, Node 24 y las URLs actuales. Una preview adicional es opcional.

El conector de Vercel ya está autorizado y se consultaron proyectos, despliegues y variables. No se verificó Root Directory ni un despliegue del código nuevo. Techsells se comprobó en Chrome y con acciones del usuario; el frontend separado de Fastcheckout todavía no tiene ese recorrido de navegador verificado.

## Reversión y límites

Revertir un despliegue no revierte los datos de la demo. Los cambios de esquema son explícitos y están separados del arranque para que una actualización del código no borre o reinicie el contenido del portafolio.

Las compras anteriores no tienen snapshots fiables del precio histórico. Las vistas conservan como respaldo el precio del producto; no se inventa el precio pasado.

El estado de revisión permite demostrar cómo se maneja un pago test con stock incoherente o un pedido antiguo incompleto. No representa un cobro ni una devolución de dinero real.

Techsells usa un preset unsigned de Cloudinary para subir imágenes. Endurecer ese acceso requiere revisar la cuenta/preset y posiblemente el frontend; retirar un SDK sin uso del backend no cambia esa configuración externa.

Fastcheckout conserva un snapshot de catálogo. Cambios futuros deben coordinarse con su frontend. Los límites compartidos por origen se ajustarán según tráfico real.
