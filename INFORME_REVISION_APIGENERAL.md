> Informe histórico: describe el estado anterior a la modernización. Consulta [la actualización local](API/ACTUALIZACION_LOCAL.md), [las pruebas](API/VERIFICACION_LOCAL.md) y [el esquema exportado](API/database/README.md) para el estado actual. Las referencias a líneas corresponden a la versión revisada originalmente.

# Informe de revisión técnica de APIGeneral

**Fecha:** 11 de noviembre de 2026
**Repositorio:** JOSY12/APIGeneral
**Base revisada:** commit `0606afb` — `Update docker-compose.yml`
**Alcance:** código de `API/`, dependencias bloqueadas, rutas, autenticación, autorización, pagos, acceso a PostgreSQL, Docker y configuración local de Vercel.

## 1. Diagnóstico

El proyecto tiene una base aprovechable: Express con módulos ES, rutas separadas de controladores, Clerk para identificar usuarios, consultas SQL mayoritariamente parametrizadas, un pool de PostgreSQL y verificación de firma de Stripe sobre el cuerpo sin transformar. No necesita una reescritura completa para mejorar sustancialmente.

Sin embargo, **no aconsejo limitar la actualización a subir versiones de paquetes**. Hay riesgos de acceso a información de otros usuarios, administración sin comprobación de privilegios, un webhook de identidad sin firma, una consulta SQL interpolada y fallos de consistencia al registrar compras.

La prioridad profesional es: **cerrar accesos indebidos, garantizar compras consistentes, corregir errores funcionales y después reorganizar el código y modernizar dependencias**.

Que la aplicación siga funcionando demuestra que algunos recorridos habituales funcionan; no acredita los recorridos de error, concurrencia, reintentos o permisos. Tampoco sería riguroso prometer una API “sin fallas”: el objetivo verificable es reducir riesgos y demostrar con pruebas los comportamientos importantes.

### Qué se hizo en esta entrega

- Revisión de todos los archivos JavaScript, configuración y lockfile.
- Comprobación inicial de sintaxis: **17 archivos, sin errores sintácticos**.
- Comprobación tras la limpieza: **16 archivos JavaScript, sin errores sintácticos**; no quedan referencias a Uriel en JavaScript y las líneas activas de `index.js` son idénticas a las anteriores. `git diff --check` no detectó problemas de espacios.
- **12 comprobaciones aisladas** con dependencias simuladas: se reprodujeron los 12 problemas investigados.
- Comprobación adicional del uso de subcadenas en CORS.
- Consulta real a npm mediante `npm audit --package-lock-only --ignore-scripts --json`.
- Eliminación de `API/public/uriel.js` y de los restos de esa funcionalidad en `API/index.js`: importación, página HTML de prueba, montaje de ruta, referencia al script y creación de esquema comentados.
- Este informe documenta las demás correcciones propuestas; **no son cambios ya implementados**.

### Límites de la revisión

No se arrancó la API contra servicios reales, no se descifró `.env.gpg`, no se crearon pagos y no se ejecutaron consultas contra PostgreSQL. Las pruebas aisladas sustituyeron Clerk, Stripe, Express Router y el pool por simulaciones: validan los controladores bajo esas condiciones, no todo el sistema desplegado.

No están incluidos los frontends consumidores, el esquema SQL, las definiciones de vistas, las restricciones ni las políticas de acceso de la base de datos. La conexión de Vercel devolvió **403 por falta de autorización al equipo**, por lo que no se verificaron sus ajustes, variables, registros o despliegue efectivo. No se afirma haber explotado problemas en producción ni que haya existido una intrusión.

No se realizó un escaneo exhaustivo de secretos en todo el historial Git; el hallazgo de credenciales se refiere a los archivos de la revisión actual.

Las referencias a líneas corresponden al código local después de la limpieza solicitada; se desplazarán al refactorizar.

## 2. Prioridades

| Prioridad | Trabajo | Motivo |
|---|---|---|
| P0 — Crítica | Firmar/verificar webhook Clerk; autorización administrativa; SQL de categorías; propiedad de pedidos | Evitar modificaciones o lecturas indebidas |
| P0 — Crítica | Transacciones e idempotencia de compras | Evitar compras pagadas registradas parcialmente |
| P1 — Alta | Dependencias con avisos; credenciales versionadas; stock; checkout; respuestas del webhook | Reducir exposición y fallos operativos |
| P1 — Alta | Perfil, categorías y validación de entradas | Corregir funciones concretas que fallan |
| P2 — Media | Configuración, conexión a BD, CORS, errores, registros y despliegue reproducible | Mejorar estabilidad y diagnóstico |
| P3 — Mantenimiento | Modularización, documentación, pruebas y limpieza de dependencias | Facilitar cambios futuros |

La prioridad de una corrección y la severidad que npm asigna a un paquete son medidas diferentes. Ambas se documentan por separado.

## 3. Seguridad y controles de acceso

### S01. Webhook de Clerk sin verificación de autenticidad — Crítica

**Evidencia:** [ClerkWebhook.js, línea 7](API/Sena/Routes/ClerkWebhook.js#L7) toma `req.body` directamente. [Index_sena.js, línea 11](API/Sena/Routes/Index_sena.js#L11) monta el webhook sin exigir sesión, lo cual es correcto para un webhook, pero falta la comprobación de su firma.

El controlador acepta creaciones, cambios y eliminaciones de usuarios. En `user.updated` también copia `administrador`, `baneado` y `rol` a PostgreSQL. Una petición fabricada puede alcanzar estas operaciones: en la prueba aislada, un evento sin cabeceras de firma recibió 200 y llegó al UPDATE de roles.

**Cómo lo mejoraría:**

- Verificar firma, identificador y antigüedad del evento antes de leer sus datos como confiables.
- Conservar el cuerpo original para el método de verificación compatible con la versión elegida del SDK.
- Configurar un secreto de firma de Clerk por entorno.
- Validar la estructura específica de cada tipo de evento; no todos traen email, nombre o los mismos campos.
- Registrar entregas procesadas y hacer creaciones, actualizaciones y eliminaciones tolerantes a reintentos.
- Tratar Clerk y PostgreSQL como sistemas separados: sus cambios no forman una sola transacción. Usar reintentos y reconciliación para sincronizarlos.

Clerk documenta una ruta pública con verificación de firma; ponerla detrás de un login impediría entregas legítimas. [Guía oficial](https://clerk.com/docs/guides/development/webhooks/syncing).

**Aceptación:** firma ausente o inválida no produce consultas de escritura; un evento válido repetido no duplica registros; un borrado válido con datos mínimos se procesa correctamente.

### S02. Iniciar sesión permite alcanzar funciones administrativas — Crítica

**Evidencia:** [Index_sena.js, línea 10](API/Sena/Routes/Index_sena.js#L10) y línea 12 requieren autenticación, pero los routers/controladores no comprueban privilegios administrativos para:

- Listar usuarios, estadísticas y compras de todos: `GET /sena/u/usuarios`.
- Crear, editar y eliminar productos y categorías.
- Leer los datos para editar productos.
- Marcar pedidos como enviados.

Además, [Rutas_publicas.js, línea 14](API/Sena/Routes/Rutas_publicas.js#L14) publica `GET /sena/pu/productos_admin` sin exigir sesión, y su consulta incluye estados que el catálogo normal excluye.

**Impacto:** el backend no impone la separación entre comprador y administrador. Ocultar botones en el frontend no sustituye ese control. La exposición efectiva de datos también depende de las vistas y políticas de BD no incluidas en el repositorio.

**Cómo lo mejoraría:** middleware central de permisos, con identidad obtenida del token verificado y privilegios obtenidos de una fuente controlada por el servidor. Definir cómo se revocan roles y cómo se aplica `baneado`; no veo comprobaciones de ese estado en los controladores. Conservar inicialmente las URLs existentes, incluso `/pu/productos_admin`, pero protegerlas antes de migrarlas.

**Aceptación:** anónimo → 401 JSON; comprador → 403 en administración; administrador autorizado → respuesta esperada. Aplicar la prueba a cada operación, no solo a la pantalla de administración.

### S03. Falta comprobar propiedad de pedidos — Alta

**Evidencia:** [Usuarios_control.js, línea 367](API/Sena/Controllers/Usuarios_control.js#L367) obtiene `userId`, pero busca el detalle solo por `sesion_id_compra`. [Marcar recibido, línea 593](API/Sena/Controllers/Usuarios_control.js#L593) también actualiza por identificador de compra sin compararlo con el propietario.

**Impacto:** conocer un identificador ajeno permite intentar operar sobre ese pedido. La prueba aislada devolvió a `user_A` una fila simulada perteneciente a `user_B`. El envío de otro pedido también pudo marcarse desde una sesión de comprador simulada.

**Cómo lo mejoraría:** filtrar en la propia consulta por identificador y propietario; para administración, exigir un permiso explícito. Validar también las transiciones: no marcar recibido un pedido que no esté en un estado permitido.

**Aceptación:** dos usuarios no pueden leer ni modificar pedidos entre sí; cambiar el identificador en la petición no evita la comprobación. Usar 404 cuando corresponda para no revelar si existe un pedido ajeno.

### S04. Consulta de categorías construida con texto del usuario — Crítica

**Evidencia:** [Productos_control.js, línea 424](API/Sena/Controllers/Productos_control.js#L424) interpola `nombre` en un SELECT. Una categoría normal como `O'Reilly` ya produce SQL con comillas mal formadas. La ausencia de parámetros también introduce riesgo de inyección SQL.

**Cómo lo mejoraría:** usar parámetros `$1` para todos los valores; decidir si la búsqueda debe ser igualdad normalizada o una búsqueda parcial. Para unicidad, definir una restricción de BD conforme a esa decisión y manejar el conflicto. La consulta previa por sí sola no evita duplicados concurrentes.

Revisar también las interpolaciones de mensajes en SQL de [Usuarios_control.js, línea 580](API/Sena/Controllers/Usuarios_control.js#L580) y línea 609, aunque allí el dato interpolado proviene de una consulta anterior.

**Aceptación:** nombres con apóstrofos se guardan o rechazan por validación de negocio, sin alterar la sintaxis SQL; entradas siempre separadas del texto de la consulta.

### S05. Fastcheckout acepta precios y destino de retorno del cliente — Alta, según uso

**Evidencia:** [controllerscompras.js, línea 58](API/Fastcheckout/controllers/controllerscompras.js#L58) usa `compras[].precio`, cantidades e imágenes enviados por el cliente. Las URLs de éxito/cancelación salen de `Origin`. El router está montado antes del middleware de Clerk.

**Impacto:** si cobra productos reales, el cliente decide el precio del cobro. Si sigue siendo una demostración, debe quedar separado de los pagos reales. La prueba aislada creó una solicitud simulada de Checkout de un centavo a partir del precio recibido.

La petición completa también pasa por CORS; probar el controlador aislado no demuestra que cualquier Origin supere ese middleware.

**Cómo lo mejoraría:** recibir IDs de productos y cantidades; obtener precios/moneda del catálogo del servidor; comprobar disponibilidad; definir retornos permitidos desde configuración. Si se necesitan compras invitadas, diseñarlas expresamente con una orden local y controles de abuso, sin exigir login solo por costumbre.

**Aceptación:** cambiar `precio` u `Origin` en el cliente no cambia el importe real ni el destino autorizado.

### S06. Credenciales de prueba y datos sensibles en código/registros — Alta

**Evidencia:**

- [MercadoPago.txt](API/MercadoPago.txt) contiene usuarios y contraseñas de cuentas de prueba en texto plano. No se reproducen sus valores en este informe.
- [index.js, línea 111](API/index.js#L111) imprime la URL completa de conexión a PostgreSQL. Si incluye contraseña, esa contraseña termina en los logs.
- [ClerkWebhook.js, línea 19](API/Sena/Routes/ClerkWebhook.js#L19) imprime el evento completo, con datos personales.
- La portada publica información de configuración; muchos controladores devuelven objetos de error internos.

**Cómo lo mejoraría:** retirar las credenciales del árbol actual y rotar las que sigan vigentes; revisar si se reutilizaron y el alcance del historial público. Borrar el archivo no revoca lo que ya se publicó. No reescribiría el historial sin coordinarlo con quienes usen el repositorio.

Usar registros estructurados con redacción de secretos y datos personales. `.env.gpg` está cifrado: no se descifró ni se confirma aquí qué contiene. Revisar también las instrucciones GPG del README y la gestión de su contraseña.

**Aceptación:** escaneo de secretos sin credenciales válidas versionadas; respuestas y logs sin cadenas de conexión, cuerpos completos de identidad ni detalles internos innecesarios.

### S07. CORS compara subcadenas y no valida configuración — Media

**Evidencia:** [index.js, línea 19](API/index.js#L19) usa `DEPLOY.includes(origin)`. Se comprobó que un valor permitido `https://tienda.example` también acepta la subcadena `https://tienda.exampl`. Eso no demuestra que cualquier dominio con un sufijo malicioso sea aceptado: el defecto concreto es comparar pertenencia textual en lugar de orígenes completos.

Si falta `DEPLOY` y llega un Origin, `includes` provoca un error. Las peticiones sin Origin se admiten.

**Cómo lo mejoraría:** convertir la configuración en una lista explícita, validar cada origen y comprobar igualdad mediante un Set. Mantener compatibilidad de `DEPLOY` durante la transición y definir cómo se habilitan los frontends de preview. Los webhooks no deberían depender del CORS del navegador.

CORS regula qué respuestas pueden leer los navegadores; clientes de servidor pueden omitir o fijar Origin. [Documentación de Express](https://expressjs.com/en/resources/middleware/cors/).

**Aceptación:** origen exacto permitido funciona con su preflight; origen distinto se rechaza según el contrato; una variable ausente produce un diagnóstico claro al arrancar.

### S08. Sin controles de abuso ni límites ajustados en la aplicación — Media

**Evidencia:** no se encontraron límites por usuario/IP ni cabeceras de seguridad añadidas por la aplicación. Los parsers aceptan hasta 50 MB. El catálogo, checkout y operaciones de escritura pueden consumir BD o servicios externos.

**Cómo lo mejoraría:** limitar cuerpos por ruta y uso real, longitudes/listas/paginación, frecuencia de checkout y escritura, y añadir cabeceras apropiadas. En instancias múltiples, usar un contador compartido o protección de plataforma; un contador solo en memoria no garantiza un límite global.

No se verificó si Vercel ya aplica WAF o controles equivalentes. Antes de limitar por IP, configurar y probar los proxies confiables; no activar confianza indiscriminada en cabeceras reenviadas.

Vercel documenta un máximo de 4,5 MB por petición de Function; configurar 50 MB en Express no amplía ese límite. Para archivos grandes, usar carga directa controlada al almacenamiento. [Límites oficiales](https://vercel.com/docs/functions/limitations).

## 4. Pagos e integridad de datos

### P01. Un fallo intermedio puede dejar una compra irrecuperable por reintento — Crítica

**Evidencia:** [StripeWebhook.js, línea 139](API/Sena/Routes/StripeWebhook.js#L139) inserta la compra y después, en consultas independientes, la notificación, dirección, productos, limpieza del carrito y descuento de stock.

Si una operación posterior falla, el registro inicial ya puede existir. En la siguiente entrega, la rama de “compra existente” solo cambia estado/sesión y crea otra notificación; no completa los pasos pendientes. La prueba aislada falló al insertar productos: el segundo intento respondió 200 sin volver a insertarlos.

**Cómo lo mejoraría:**

1. Verificar el evento y obtener de Stripe los datos necesarios antes de mantener bloqueos de BD.
2. Abrir una transacción con **un mismo cliente del pool**.
3. Reclamar el evento mediante una clave única y controlar también la unicidad de la operación de compra.
4. Aplicar en esa transacción los cambios relacionados de compra, artículos, stock y notificaciones.
5. Confirmar y marcar procesado solo al terminar; ante fallo, rollback y respuesta de error.
6. Incorporar reconciliación para pagos ya cobrados cuyo registro local haya fallado.

No basta con añadir `BEGIN` y seguir llamando `DBPostgres.query`: todas las sentencias de una transacción deben usar el mismo cliente adquirido y liberarlo en `finally`. [Guía de node-postgres](https://node-postgres.com/features/transactions).

**Aceptación:** un fallo inducido en cada escritura no deja efectos parciales; reintentar completa una sola compra.

### P02. Falta idempotencia robusta y control de entregas concurrentes — Alta

**Evidencia:** el webhook busca una compra y luego decide insertar/actualizar, pero no registra `event.id`. No se incluyen restricciones SQL para verificar protección frente a concurrencia. Una entrega repetida también puede duplicar notificaciones; dos entregas simultáneas pueden superar la comprobación previa.

**Cómo lo mejoraría:** registro durable de eventos con clave única, estado de procesamiento y resultado; unicidad de sesión/operación de pago según el modelo real; transiciones de estado que no retrocedan una compra ya confirmada por un evento anterior. Evitar claves genéricas repetidas como `'vacio'` para representar sesiones ausentes: usar NULL y el identificador que corresponda.

Stripe admite entregas duplicadas y no garantiza orden. [Guía oficial de webhooks](https://docs.stripe.com/webhooks).

**Aceptación:** misma entrega secuencial o concurrente produce un solo efecto; eventos fuera de orden no degradan una compra válida. Esta garantía necesita verificar las restricciones reales de BD.

### P03. Respuestas incompletas y error SQL en el webhook — Alta

**Evidencia:** [StripeWebhook.js, línea 275](API/Sena/Routes/StripeWebhook.js#L275) hace `return res.status(400)` sin enviar ni terminar la respuesta. La prueba aislada confirmó que queda sin finalizar. En la línea 223 aparece `estado.enviado` en el listado de columnas de un INSERT, en lugar de separar `estado` y `enviado`.

Además, se busca al usuario antes de seleccionar el tipo de evento y después se accede a `rows[0]` sin comprobar su existencia.

**Cómo lo mejoraría:** firma inválida → 400 terminado; fallo temporal de persistencia → 5xx terminado para permitir reintento; evento válido irrelevante → 2xx terminado. Seleccionar primero el tipo, validar sus campos y resolver de forma controlada eventos sin usuario.

Fastcheckout escribe metadata distinta de SENA. Si comparten cuenta y destino de webhook, no debe asumirse que todo `checkout.session.completed` contiene `metadata.userid`. Definir un identificador de flujo/orden y separar o enrutar esas entregas.

**Aceptación:** todos los caminos responden; fallos de firma, BD y eventos de otro flujo se distinguen; el recorrido de pago fallido no ejecuta SQL mal formado.

### P04. Stock sin reserva ni actualización condicional — Alta

**Evidencia:** [StripeWebhook.js, línea 203](API/Sena/Routes/StripeWebhook.js#L203) resta unidades sin condición de disponibilidad. [Stripe_control.js, línea 59](API/Sena/Controllers/Stripe_control.js#L59) abre Checkout sin una reserva visible.

**Impacto:** dos clientes pueden pagar por las últimas unidades. Si no hay restricciones adicionales, el stock puede quedar negativo; si la BD lo impide, el pago puede haberse cobrado antes del rechazo.

**Cómo lo mejoraría:** definir una estrategia comercial de reserva con vencimiento o un procedimiento explícito de compensación/reembolso. Usar decremento condicional atómico dentro de la transacción y comprobar las filas afectadas; una restricción de stock no negativo es una protección adicional. Liberar reservas cuando corresponda.

**Aceptación:** dos compras concurrentes por la última unidad no se confirman ambas; un pago ya cobrado con conflicto tiene una resolución registrada y recuperable.

### P05. Checkout se crea antes de validar todos sus requisitos — Alta

**Evidencia:** [Stripe_control.js, línea 59](API/Sena/Controllers/Stripe_control.js#L59) crea la sesión y recién en la línea 76 consulta la dirección. Para producto individual accede a `rows[0]` sin confirmar que exista; un carrito vacío termina enviando una lista vacía a Stripe.

**Cómo lo mejoraría:** comprobar usuario, carrito, cantidades, disponibilidad y dirección antes de llamar al proveedor. Crear una orden local con importe, moneda y dirección fijados para ese intento; usar una clave de idempotencia vinculada al intento. Obtener importes del servidor y convertir a unidades monetarias menores de forma exacta, evitando errores de coma flotante con `precio * 100`.

El precio de SENA ya se obtiene de una vista de BD; conservaría esa decisión. Mantendría USD mientras se verifica el contrato comercial: cambiar la moneda sería un cambio de negocio.

**Aceptación:** carrito vacío o dirección ausente no crean sesiones; reintentar el mismo intento no abre cobros independientes; cambiar la dirección mientras se paga no altera silenciosamente la entrega acordada.

### P06. Artículos paginados y datos históricos de la compra — Media

**Evidencia:** [StripeWebhook.js, línea 178](API/Sena/Routes/StripeWebhook.js#L178) recupera `line_items` expandidos y recorre solo `data`, sin consultar `has_more`. Stripe indica que esa expansión contiene solo una primera parte de los artículos; hay un endpoint paginado para obtenerlos todos. [Referencia oficial](https://docs.stripe.com/api/checkout/sessions/line_items).

El INSERT local de artículos guarda sesión, producto y cantidad. No se ve aquí un snapshot de precio, moneda o nombre; las vistas podrían aportarlo, pero no están disponibles para comprobarlo.

**Cómo lo mejoraría:** recorrer todas las páginas; reconciliar cantidades e importes con la orden; comprobar el estado de pago antes del cumplimiento y conservar snapshots históricos. Considerar eventos adicionales si en el futuro se habilitan medios de pago diferidos. [Guía de cumplimiento de Stripe](https://docs.stripe.com/checkout/fulfillment.md?ui=full-page).

**Aceptación:** un pedido que supera la primera página registra todos sus artículos; modificar después un producto no cambia los datos históricos de su venta.

### P07. Escrituras relacionadas fuera de transacciones — Alta

**Evidencia:** [Productos_control.js, línea 344](API/Sena/Controllers/Productos_control.js#L344) elimina imágenes/categorías antes de terminar la edición. La creación de usuario en ClerkWebhook hace varias inserciones independientes. Cambiar dirección predeterminada primero desmarca todas y luego intenta marcar la nueva.

**Cómo lo mejoraría:** transacciones por operación de negocio; restricciones únicas para favoritos, carrito por usuario/producto y la dirección predeterminada, tras verificar lo que ya existe. Comprobar propiedad y existencia de la dirección antes de desmarcar la anterior. Los efectos externos de Clerk necesitan reconciliación, no un supuesto rollback distribuido.

**Aceptación:** fallar una inserción de imagen conserva el producto anterior; elegir una dirección inexistente no elimina la predeterminada actual; concurrencia no crea duplicados.

## 5. Errores funcionales y calidad

### F01. Actualizar y borrar perfil no cumplen sus rutas — Alta

**Evidencia:** [Usuarios_control.js, línea 86](API/Sena/Controllers/Usuarios_control.js#L86) usa `nombre`, `edad`, `email`, `claveacceso` e `id` sin declararlos; la primera referencia está fuera del try. La prueba devolvió `ReferenceError: nombre is not defined`.

El DELETE de `/sena/u/perfil` llama a una función que exige `req.params.id`, pero esa ruta no tiene `:id`. La prueba devolvió 400 antes de consultar la BD.

**Cómo lo mejoraría:** tomar la identidad de `getAuth(req)`, definir campos editables y decidir qué datos administra Clerk. Retirar el modelo legado de contraseña local si la identidad pertenece a Clerk; sincronizar las bajas sin romper compras históricas. Los handlers “admin” exportados pero no montados necesitan una decisión explícita: no son endpoints actualmente accesibles por el mero hecho de estar exportados.

**Aceptación:** un usuario modifica/borra únicamente su perfil según la política definida, sin referencias indefinidas ni cambios de identidad elegidos por el cliente.

### F02. Borrar una categoría puede ejecutar el DELETE y devolver 500 — Alta

**Evidencia:** [Productos_control.js, línea 467](API/Sena/Controllers/Productos_control.js#L467) responde con `{ user }`, pero esa variable no existe. Se reprodujo una escritura exitosa seguida de 500.

También hay referencias latentes indefinidas: `error` fuera de su ámbito en la línea 78 y `clerkClient` sin importar en `cloudinary`, línea 408. Esta última función no está conectada a las rutas revisadas.

**Cómo lo mejoraría:** responder con el resultado real y comprobar `rowCount`; incorporar lint para detectar variables no definidas. No conectar código legado a rutas sin revisar su autorización y contrato.

**Aceptación:** borrar algo existente da una respuesta coherente; inexistente se distingue; ninguna rama usa identificadores no declarados.

### F03. Validación de entradas incompleta o contradictoria — Alta

**Evidencia:** [Productos_control.js, línea 15](API/Sena/Controllers/Productos_control.js#L15) accede a `fotos.length` antes de comprobar que sea un array. La prueba produjo TypeError. Validaciones como `!stock` rechazan cero aunque después se intenta permitir valores no negativos. Cantidades de carrito, calificaciones, direcciones, paginación y filtros no tienen validación consistente.

**Cómo lo mejoraría:** esquemas compartidos para body, parámetros y query; comprobar tipos, enteros, finitud, límites, listas, enums y relaciones entre campos. Definir si stock cero es válido y si un precio cero está permitido por negocio. Validar por separado las transiciones de estado.

Los filtros de precio usan `parseInt`, perdiendo decimales; `Pagina` puede ser inválida, negativa o enorme. Ordenar con una segunda clave estable evita resultados ambiguos cuando varios productos tienen el mismo precio.

**Aceptación:** entradas mal formadas → 400 JSON controlado; cantidades negativas/fraccionarias y calificaciones fuera del rango acordado no llegan a SQL.

### F04. Uso incorrecto del resultado de PostgreSQL — Media

**Evidencia:** [Usuarios_control.js, línea 572](API/Sena/Controllers/Usuarios_control.js#L572) usa `if (rows)`: un array vacío es verdadero. En otros sitios se devuelve éxito sin revisar las filas afectadas. `modificar_cantidad` repite la misma condición en if/else-if y termina respondiendo un error de usuario cuando el producto no está en el carrito.

**Cómo lo mejoraría:** usar `rows.length`, `rowCount` o `RETURNING` según corresponda; para escrituras, incluir identidad y condición en la misma sentencia siempre que sea posible. Definir el contrato de “ya existe”, “no encontrado” y operaciones repetidas.

**Aceptación:** no acceder a `rows[0]` sin comprobarlo; los recursos ausentes no se confunden con fallos de autenticación.

### F05. Respuestas heterogéneas y manejo global de errores ausente — Media

**Evidencia:** se mezclan strings, arrays y claves `error`, `Error`, `errores`, `exito`, `exit`, `Exito`. Algunas listas vacías son 400/404; otras devuelven 200 con un objeto de error. No hay middleware final propio de errores ni 404 JSON para la API.

**Cómo lo mejoraría:** errores internos normalizados y un traductor final que inicialmente conserve la respuesta esperada por cada frontend. Después, un contrato documentado, por ejemplo `{ error: { code, message, requestId } }`, en una versión nueva o transición coordinada. La API debe responder 401/403 JSON, evitando redirecciones de login inesperadas.

La documentación actual de Clerk marca `requireAuth()` como obsoleto para nuevas protecciones y recomienda `clerkMiddleware()` con `getAuth()`; aplicar esa migración al actualizar el SDK, con pruebas. [Referencia de Clerk](https://clerk.com/docs/reference/express/overview).

**Aceptación:** todos los caminos terminan una respuesta; no se filtran objetos de error; los consumidores existentes mantienen sus casos válidos.

## 6. Operación, arquitectura y despliegue

### O01. Dependencias con avisos de seguridad — Alta

Resultado de npm sobre el lockfile del repositorio:

| Severidad de npm | Dependencias señaladas |
|---|---:|
| Crítica | 2 |
| Alta | 6 |
| Moderada | 4 |
| Baja | 1 |
| Total | 13 |

Es un conteo de dependencias señaladas por npm, con avisos directos y propagados, no 13 ataques distintos demostrados. Se incluyeron dependencias de desarrollo.

| Dependencia | Versión(es) del lockfile | Severidad npm | Directa |
|---|---|---|---|
| `@clerk/shared` | 2.22.0; 3.5.0; 3.7.2 | Crítica | No |
| `proxy-addr` | 2.0.7 | Crítica | No |
| `@clerk/express` | 1.4.7 | Alta | Sí |
| `body-parser` | 2.2.0 | Alta | No |
| `cloudinary` | 2.6.0 | Alta | Sí |
| `js-cookie` | 3.0.5 | Alta | No |
| `lodash` | 4.17.21 | Alta | No |
| `path-to-regexp` | 8.2.0 | Alta | No |
| `morgan` | 1.10.0 | Moderada | Sí, desarrollo |
| `qs` | 6.13.0; 6.14.0 | Moderada | No |
| `uuid` | 8.3.2 | Moderada | No |
| `uuidv4` | 6.2.13 | Moderada | Sí |
| `on-headers` | 1.0.2 | Baja | No |

Avisos relevantes devueltos por el registro: [protección de rutas de Clerk](https://github.com/advisories/GHSA-vqx2-fgx2-5wq9), [autorización de Clerk](https://github.com/advisories/GHSA-w24r-5266-9c3c), [proxy-addr](https://github.com/advisories/GHSA-jqcg-44mw-7w3h), [Cloudinary](https://github.com/advisories/GHSA-g4mf-96x5-5m2c) y [body-parser](https://github.com/advisories/GHSA-27r3-jxmh-p828).

**Cómo lo mejoraría:** actualizar por grupos y probar compatibilidad, priorizando autenticación/HTTP. Retirar `@clerk/clerk-sdk-node`, `uuidv4` y `cloudinary` si se confirma que no se necesitan: no encontré imports activos de esos paquetes; una función llamada `cloudinary` no importa ese SDK. Usar `crypto.randomUUID()` cuando realmente haga falta un UUID.

npm propone para `uuidv4` un cambio mayor hacia una versión antigua; **no aplicaría automáticamente `npm audit fix --force`**. Resolvería la dependencia sobrante o la migración de forma explícita. La actualización del SDK de Stripe también exige comprobar su versión de API y los eventos configurados.

**Aceptación:** instalación limpia reproducible, pruebas de contrato y revisión de avisos pendientes con justificación de alcance. El audit terminó con código 1 porque encontró avisos; no significa que la consulta haya fallado.

### O02. Morgan es una dependencia de ejecución declarada como desarrollo — Media

**Evidencia:** [index.js, línea 4](API/index.js#L4) importa `morgan` siempre, pero `package.json` lo declara en devDependencies.

**Impacto:** una instalación con `npm ci --omit=dev` no puede arrancar la aplicación. No se comprobó que el Vercel actual omita esas dependencias.

**Cómo lo mejoraría:** mover el logger utilizado en producción a dependencies o reemplazarlo por uno estructurado. Definir qué instalación se usa en desarrollo, CI y producción, y probar el arranque sin herramientas de desarrollo.

### O03. Configuración tardía y selección silenciosa de entorno — Alta

**Evidencia:** [index.js, línea 7](API/index.js#L7) importa dotenv después de módulos que inicializan el pool y Stripe. Depender de ese orden puede hacer que, en local, dichos módulos se inicialicen antes de cargar `.env`. En Vercel, las variables ya inyectadas no dependen de dotenv.

[BDPostgres.js, línea 5](API/BDPostgres.js#L5) elige Docker para cualquier valor de `POSTGRES_DOCKER` distinto de `POSTGRES`, incluso un error tipográfico. No hay validación central de variables obligatorias ni puerto local de respaldo.

**Cómo lo mejoraría:** un módulo de configuración que cargue/valide el entorno antes de crear clientes; enum explícito para el modo de BD; diagnóstico que muestre nombres de variables faltantes, nunca valores secretos. Mantener compatibilidad con los nombres actuales y documentar alias si se quieren nombres más claros.

**Aceptación:** falta de configuración detiene el arranque con un mensaje seguro y preciso; tests locales y Vercel seleccionan la BD esperada.

### O04. Arranque condicionado a DDL y ciclo de conexión mejorable — Media

**Evidencia:** [index.js, línea 108](API/index.js#L108) ejecuta `CREATE SCHEMA` antes de escuchar. Un error se imprime y se absorbe. [BDPostgres.js](API/BDPostgres.js) ya crea un pool a nivel de módulo, lo cual conviene conservar, pero no explicita límites, tiempos de espera ni manejo de errores del pool.

**Cómo lo mejoraría:** separar `app` de `server` local, exportar la app para pruebas y despliegue, retirar DDL del arranque y usar migraciones. Configurar pool/timeouts para el proveedor y número de instancias; verificar TLS y certificados conforme al proveedor, sin desactivar la validación indiscriminadamente. Añadir health/readiness y cierre ordenado al servidor local.

Vercel admite tanto exportar Express como el patrón `app.listen`; **el listen actual no es por sí solo una incompatibilidad demostrada**. El problema observado es acoplar inicialización, DDL y arranque. [Express en Vercel](https://vercel.com/docs/frameworks/backend/express).

**Aceptación:** importar la app para pruebas no abre puertos ni modifica el esquema; una caída de BD tiene timeout y respuesta/diagnóstico definidos.

### O05. Base de datos no reproducible desde el repositorio — Alta para mantener/desplegar

**Evidencia:** no hay archivos SQL ni migraciones. Se usan numerosas tablas y vistas, por ejemplo `comprar_stripe`, `Filtrar_Producto`, `admin_todos_usuarios`, `compras_usuario` y `datos_techsells`. Crear solo el esquema no las reconstruye.

El webhook de baja usa `AtributosUsuarios`, mientras otros recorridos usan `Atributos_usuarios`: la diferencia del guion bajo es significativa. El orden de borrado puede chocar con claves foráneas; no puede resolverse sin ver el esquema.

**Cómo lo mejoraría:** obtener un esquema sin datos ni secretos, versionar una línea base y migraciones incrementales; documentar vistas, claves, índices y política de borrados. Revisar y crear índices según consultas y EXPLAIN en un entorno de prueba, no añadirlos por intuición a ciegas.

Verificar restricciones para pares usuario/producto, identificadores de pago, calificaciones y dirección predeterminada. Su ausencia en el repo **no demuestra que falten en la BD real**. Inventariar antes de proponer ALTER TABLE.

**Aceptación:** una BD de pruebas vacía puede reconstruirse y pasar los recorridos; las migraciones se prueban también sobre una copia con datos representativos.

### O06. Docker y versión de runtime no son reproducibles — Media

**Evidencia:** [dockerfile](API/dockerfile) usa `node:latest`, `npm install` y modo watch; [docker-compose.yml](API/docker-compose.yml) usa `postgres:latest` y pide `Dockerfile`, mientras el archivo versionado es `dockerfile`. Ese nombre puede fallar en sistemas sensibles a mayúsculas.

`.dockerignore` solo excluye node_modules, de modo que `COPY . .` puede incorporar un `.env` local y otros archivos innecesarios. `.gitignore` no cubre todas las variantes habituales de `.env`.

**Cómo lo mejoraría:** elegir una versión mayor de Node soportada y validada, alinearla en engines, CI, Docker y Vercel; por ejemplo, evaluar 24.x como objetivo conservador compatible, no cambiar el runtime productivo sin comprobarlo. Fijar PostgreSQL a una versión conocida, usar `npm ci`, separar desarrollo/producción, alinear el nombre del Dockerfile y excluir secretos del contexto de build. No sustituir imágenes de PostgreSQL de un volumen existente sin un plan de actualización.

Vercel permite seleccionar la versión mayor y aplicar actualizaciones menores/parches. [Versiones oficiales](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions).

**Aceptación:** build limpio en Linux, arranque con dependencias de producción e imagen sin archivos de secretos.

### O07. Duplicación y responsabilidades mezcladas — Media

**Evidencia:** controladores de usuarios y productos de 620 y 494 líneas; lógica SQL, permisos, validación, proveedor de pagos y respuesta HTTP conviven. Los listados público/admin duplican filtros y conteos. Se repiten inserciones de notificaciones y casi todos los bloques de manejo de errores.

**Cómo lo mejoraría:** mantener un monolito modular y extraer primero piezas concretas: permisos, validadores, configuración, notificaciones, repositorios y servicios de órdenes. Reutilizar filtros sin permitir que el cliente active el modo administrativo. Unificar la política de errores, manteniendo adaptadores de respuesta compatibles.

No introduciría microservicios, un ORM ni una migración completa a TypeScript para resolver las vulnerabilidades iniciales. TypeScript/JSDoc pueden incorporarse gradualmente cuando existan pruebas y contratos.

### O08. No hay barrera automatizada contra regresiones — Alta para actualizar con confianza

**Evidencia:** scripts solo dev/start; no hay suite de pruebas, lint, especificación de API ni workflows versionados.

**Cómo lo mejoraría:** lint que detecte variables indefinidas; pruebas de permisos por rol y propietario; integración con PostgreSQL de pruebas; simulación de errores/reintentos de Stripe y Clerk; contratos de los frontends. Usar CI para comprobarlos antes de integrar en la rama de producción.

**Aceptación:** un PR que elimina una comprobación de propietario, rompe una respuesta o falla a mitad de una compra no puede superar la validación.

## 7. Arquitectura propuesta

Conservaría Express, Clerk, PostgreSQL y Stripe. Una estructura inicial suficiente sería:

```text
API/
  index.js                    # entrada compatible con el despliegue validado
  src/
    app.js                    # ensambla middleware y rutas; exporta Express
    server.js                 # listen solo para ejecución local
    config/env.js             # carga y validación
    db/pool.js
    middleware/
      authenticate.js
      authorize.js
      validate.js
      error-handler.js
    modules/
      productos/
        routes.js
        controller.js
        service.js
        repository.js
        schemas.js
      usuarios/
      carrito/
      direcciones/
      pedidos/
    integrations/
      clerk/
      stripe/
    webhooks/
  migrations/
  tests/
  .env.example                # nombres/documentación; sin secretos
```

El controlador traduce HTTP; el servicio aplica reglas y límites transaccionales; el repositorio ejecuta SQL; las integraciones encapsulan proveedores. No hace falta crear todas esas capas en funciones triviales: extraerlas donde reduzcan repetición y hagan comprobables las reglas.

### Matriz mínima de acceso objetivo

| Operación | Público | Comprador autenticado | Administrador |
|---|---|---|---|
| Catálogo disponible, categorías, comentarios publicados | Sí | Sí | Sí |
| Catálogo administrativo y datos para edición | No | No | Sí |
| Crear/editar/borrar productos o categorías | No | No | Sí |
| Perfil, carrito, favoritos, direcciones, notificaciones | No | Solo propios | Acceso especial solo si está definido |
| Historial/detalle de pedido | No | Solo propios | Permiso administrativo explícito |
| Marcar enviado | No | No | Sí |
| Marcar recibido | No | Pedido propio y estado válido | Según política documentada |
| Listar todos los usuarios/compras/estadísticas | No | No | Sí |
| Webhooks | Accesibles sin sesión, pero solo eventos con firma válida | Igual | Igual |

Si se conserva compra invitada en Fastcheckout, merece su política independiente, con precios del servidor y orden verificable. Un usuario baneado debe quedar excluido de las operaciones que defina la política.

## 8. Compatibilidad con GitHub y Vercel

### Cambios que pueden desplegarse como código

Parametrizar consultas, corregir variables/respuestas, añadir validación compatible, separar módulos, redactar logs, eliminar código muerto y actualizar paquetes compatibles. Aun así, deben pasar los contratos y el preview.

### Cambios que necesitan preparación adicional una vez

| Preparación | Por qué no basta un push |
|---|---|
| Secreto de firma Clerk y método de verificación compatible | No aparece configurado en el código; sin él no se pueden aceptar eventos auténticos |
| Fuente de roles/permisos y revocación | Los administradores reales deben conservar su acceso y los compradores perder el acceso indebido |
| Rotación de credenciales vigentes | Publicar código no revoca credenciales |
| Migraciones/restricciones/índices y reconciliación | Modifican datos o esquema persistente, fuera del bundle de Vercel |
| Revisión de Stripe y sus destinos/eventos | SDK, versión API, secretos y metadata deben coincidir |
| Entornos de pruebas aislados | Un preview conectado a BD/pagos reales puede modificar producción |
| Confirmación de proyecto, rama, Root Directory y runtime | No pude consultar estos ajustes por el 403 del conector |

La carpeta real versionada del backend es **`API/`**, con mayúsculas. Para el despliegue actual hay que confirmar cómo está configurada Root Directory y conservarlo hasta validar cualquier cambio.

`vercel.json` usa `builds` con `@vercel/node` y routes. No lo reemplazaría a la vez que se corrigen pagos/autenticación. Primero comprobaría ese despliegue en preview; la adopción del soporte actual de Express sería otro cambio comprobable.

Mantendría las rutas `/sena`, `/fastcheckout`, los parámetros `Categorias[]`, `Minimo`, `Maximo`, `Pagina`, `Nombre` y las respuestas consumidas por los frontends durante la transición. Los accesos que hoy son indebidos deben empezar a rechazarse; eso es una corrección deliberada y requiere que el frontend maneje 401/403.

Una vez preparada y comprobada la integración, el flujo habitual sí puede seguir siendo **push a GitHub → build de Vercel → despliegue**, con CI como barrera de calidad. No es necesario añadir un segundo sistema que despliegue lo mismo si la integración Git ya lo hace. [Integración Git de Vercel](https://vercel.com/docs/git).

## 9. Orden de implementación recomendado

### Fase A — Establecer una referencia y cerrar exposición

1. Inventariar clientes, contratos, rutas en uso, esquema/vistas y ajustes productivos sin recopilar secretos en el informe.
2. Crear pruebas de permisos y contrato en entorno aislado.
3. Corregir S01–S06; revisar dependencias de autenticación/HTTP con avisos.
4. Conservar rutas y comportamientos válidos; verificar que los administradores legítimos sigan operando.
5. Preparar cambios de secretos y roles antes de publicar el nuevo código que los exija.

**Salida:** eventos falsos, compradores administradores y accesos cruzados son rechazados con pruebas.

### Fase B — Hacer recuperables las compras

1. Versionar migraciones verificadas contra el esquema real.
2. Definir orden local, snapshots, reservas, claves únicas y estados.
3. Implementar transacciones, idempotencia, paginación y clasificación de errores.
4. Probar concurrencia, entregas repetidas y fallo en cada escritura.
5. Incorporar reconciliación y revisar compras antiguas que puedan estar incompletas, mediante un proceso específico.

**Salida:** un pago confirmado se refleja una sola vez; los fallos se recuperan sin efectos parciales.

### Fase C — Corregir funciones y reducir deuda

1. Reparar perfil, categorías, cantidades y direcciones.
2. Centralizar configuración, validación y errores.
3. Extraer módulos/reutilizar filtros y notificaciones.
4. Retirar dependencias y código sin uso; mejorar README y documentar contratos.

**Salida:** cambios pequeños y comprobables, con reglas de negocio separadas de HTTP.

### Fase D — Validar y publicar

1. Alinear runtime y ejecutar instalación limpia, lint, pruebas y audit.
2. Desplegar preview con BD aislada, Clerk de pruebas y Stripe test.
3. Verificar los frontends reales de comprador y administrador contra ese preview.
4. Preparar copias de seguridad y migraciones compatibles con la versión anterior.
5. Integrar por partes a producción mediante la integración Git existente, tras completar la validación.
6. Observar errores, latencia, conexiones y webhooks fallidos; tener lista la reversión.

No agruparía toda la modernización en un único commit que cambie a la vez rutas, runtime, SDKs, esquema y lógica de pagos.

## 10. Condiciones antes de actualizar producción

- [ ] No hay escrituras de usuarios desde eventos Clerk sin firma válida.
- [ ] Cada operación administrativa comprueba privilegios y estado del usuario.
- [ ] Dos cuentas no pueden operar sobre pedidos, direcciones o datos privados entre sí.
- [ ] No quedan valores de usuario interpolados en SQL.
- [ ] Inputs inválidos y recursos ausentes producen respuestas controladas.
- [ ] Los precios/retornos del cliente no controlan el cobro real.
- [ ] Pagos repetidos, concurrentes o con errores intermedios no duplican ni dejan registros parciales.
- [ ] Carritos vacíos, stock insuficiente y dirección ausente se validan antes de Checkout.
- [ ] Todos los artículos paginados se registran y el estado de pago se valida.
- [ ] Credenciales vigentes expuestas han sido rotadas y los logs están redactados.
- [ ] El esquema real y las migraciones están versionados y probados.
- [ ] Dependencias con avisos críticos/altos han sido resueltas o evaluadas con evidencia de alcance.
- [ ] Instalación limpia y arranque funcionan con la configuración productiva prevista.
- [ ] Preview y producción tienen variables y servicios apropiadamente separados.
- [ ] Contratos de frontend, CORS y rutas existentes pasan pruebas.
- [ ] Hay copia de seguridad, observabilidad y un procedimiento de reversión.

Revertir un despliegue **no revierte automáticamente la base de datos ni un cobro**. Usar migraciones aditivas compatibles, no borrar columnas antiguas en la misma entrega que introduce las nuevas y definir recuperación de datos por separado.

## 11. Evidencia de las comprobaciones aisladas

Se ejecutaron los módulos originales mediante `vm.SourceTextModule` de Node, sustituyendo imports por implementaciones de prueba. No se instalaron paquetes ni se hicieron peticiones a endpoints productivos.

| Caso | Resultado observado |
|---|---|
| Actualizar perfil | ReferenceError por `nombre` no declarado |
| Borrar perfil con los parámetros de su ruta real | 400 por falta de un id que la ruta no proporciona |
| Borrar categoría | DELETE simulado ejecutado; respuesta 500 por `user` no declarado |
| Crear producto sin arrays | TypeError leyendo `length` |
| Categoría con apóstrofo | Texto incorporado directamente en SQL, sin parámetros |
| Detalle de pedido de otra cuenta | Fila ajena devuelta al usuario simulado |
| Marcar enviado desde comprador | UPDATE del pedido ajeno alcanzado |
| Dirección predeterminada inexistente | Se desmarca la anterior y se responde éxito aunque la nueva afecta cero filas |
| Evento Clerk sin firma | Llega al UPDATE de roles y devuelve 200 |
| Firma Stripe inválida | Se fija 400, pero no se envía/termina respuesta |
| Reintento tras fallo insertando artículos | Compra previa existe; segundo intento devuelve 200 y no repara los artículos |
| Fastcheckout con precio del cliente | La solicitud simulada usa ese importe y el Origin para retorno |

Comprobación adicional: `DEPLOY.includes(origin)` acepta un origen que es subcadena del configurado.

Estos resultados deben convertirse en pruebas de regresión permanentes al implementar las correcciones. La infraestructura temporal usada para esta inspección no se incorporó como suite al repositorio.

## 12. Resultado de esta entrega y próximo cambio útil

Queda eliminada la funcionalidad antigua solicitada y queda preparado el plan de mejora. El resto del backend conserva su comportamiento actual; los problemas descritos siguen pendientes hasta implementar y verificar sus correcciones. No se ejecutó commit, push, despliegue ni migración.

El primer conjunto de cambios con más valor es **webhook Clerk verificado + permisos administrativos + propiedad de pedidos + SQL parametrizado**, acompañado de pruebas. A continuación, la prioridad es la consistencia transaccional de pagos. Ese orden aporta más seguridad que empezar por renombrar archivos o formatear todo el proyecto.
