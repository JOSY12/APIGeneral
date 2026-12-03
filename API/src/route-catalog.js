// Public documentation only. Authorization is enforced by the routers and controllers.
const route = (method, path, group, auth, description, detail = '') => ({
  method,
  path,
  group,
  auth,
  description,
  detail
})

export const authorizationTypes = {
  misfit: {
    label: 'Clerk · MisfitGames',
    description:
      'Sesión de la aplicación Clerk dedicada, membresía propia y capacidades habilitadas.'
  },
  cron: {
    label: 'Cron Vercel',
    description: 'Authorization: Bearer CRON_SECRET. Solo mantenimiento del servidor.'
  },
  public: { label: 'Pública', description: 'No requiere iniciar sesión.' },
  clerk: {
    label: 'Clerk · usuario',
    description: 'Sesión de Clerk válida y perfil sincronizado, activo y sin suspensión.'
  },
  admin: {
    label: 'Clerk · admin',
    description: 'Sesión de Clerk y permiso de administrador comprobado en el servidor.'
  },
  'clerk-signature': {
    label: 'Firma Clerk',
    description: 'Webhook del proveedor: cabeceras svix-id, svix-timestamp y svix-signature.'
  },
  'stripe-signature': {
    label: 'Firma Stripe',
    description: 'Webhook del proveedor: cabecera Stripe-Signature. No utiliza una sesión Clerk.'
  }
}

export const routeCatalog = [
  route(
    'GET',
    '/misfitgames/public/config',
    'MisfitGames',
    'public',
    'Capacidades disponibles de MisfitGames.'
  ),
  route(
    'POST',
    '/misfitgames/account/sync',
    'MisfitGames',
    'misfit',
    'Sincroniza la membresía desde Clerk dedicado.'
  ),
  route('GET', '/misfitgames/me', 'MisfitGames', 'misfit', 'Perfil propio de MisfitGames.'),
  route(
    'PATCH',
    '/misfitgames/me',
    'MisfitGames',
    'misfit',
    'Actualiza únicamente el nombre público propio.'
  ),
  route(
    'DELETE',
    '/misfitgames/me',
    'MisfitGames',
    'misfit',
    'Elimina la cuenta propia; exige confirmación y autenticación reciente.'
  ),
  route(
    'GET',
    '/misfitgames/me/preferences',
    'MisfitGames',
    'misfit',
    'Preferencias propias del estudio.'
  ),
  route(
    'PUT',
    '/misfitgames/me/preferences',
    'MisfitGames',
    'misfit',
    'Guarda preferencias completas; correo no disponible responde 409.'
  ),
  route(
    'GET',
    '/misfitgames/me/notifications',
    'MisfitGames',
    'misfit',
    'Avisos propios con cursor y conteo de no leídos.'
  ),
  route(
    'PATCH',
    '/misfitgames/me/notifications/:id',
    'MisfitGames',
    'misfit',
    'Marca un aviso propio como leído.'
  ),
  route(
    'POST',
    '/misfitgames/me/notifications/read-all',
    'MisfitGames',
    'misfit',
    'Marca todos los avisos propios como leídos.'
  ),
  route(
    'GET',
    '/misfitgames/me/support',
    'MisfitGames',
    'misfit',
    'Historial propio de soporte con cursor.'
  ),
  route(
    'POST',
    '/misfitgames/me/support',
    'MisfitGames',
    'misfit',
    'Persiste un ticket propio con límites e idempotencia.'
  ),
  route(
    'GET',
    '/misfitgames/me/export',
    'MisfitGames',
    'misfit',
    'Descarga exclusivamente los datos propios de MisfitGames.'
  ),
  route('GET', '/', 'Sistema', 'public', 'Panel de estado y documentación de APIGeneral.'),
  route(
    'GET',
    '/internal/services/check',
    'Sistema',
    'cron',
    'Revisión semanal de proveedores y frontends.',
    'Solo lecturas; devuelve 503 si falla algún servicio. Requiere el secreto del cron.'
  ),
  route(
    'GET',
    '/health',
    'Sistema',
    'public',
    'Comprueba que la API responde.',
    'No consulta la base de datos.'
  ),
  route(
    'GET',
    '/ready',
    'Sistema',
    'public',
    'Comprueba la conexión a PostgreSQL.',
    'Devuelve 503 si la base no está disponible.'
  ),
  route(
    'GET',
    '/api/routes',
    'Sistema',
    'public',
    'Catálogo de rutas y requisitos de autorización en JSON.'
  ),
  route(
    'GET',
    '/sena/pu/productos',
    'Catálogo',
    'public',
    'Lista productos disponibles con filtros y paginación.'
  ),
  route(
    'GET',
    '/sena/pu/inicio_landing_page',
    'Catálogo',
    'public',
    'Productos recientes y mejor valorados de la portada.'
  ),
  route(
    'GET',
    '/sena/pu/productos/:id',
    'Catálogo',
    'public',
    'Detalle de un producto disponible.'
  ),
  route('GET', '/sena/pu/categorias', 'Catálogo', 'public', 'Lista las categorías del catálogo.'),
  route(
    'GET',
    '/sena/pu/comentarios/:id',
    'Catálogo',
    'public',
    'Consulta los comentarios de un producto.'
  ),
  route('GET', '/sena/u/perfil', 'Cuenta', 'clerk', 'Consulta tu perfil.'),
  route(
    'PUT',
    '/sena/u/perfil',
    'Cuenta',
    'clerk',
    'Actualiza tu perfil y sincroniza los datos con Clerk.'
  ),
  route(
    'DELETE',
    '/sena/u/perfil',
    'Cuenta',
    'clerk',
    'Elimina tu cuenta y anonimiza el perfil.',
    'Conserva el historial de compras.'
  ),
  route('GET', '/sena/u/notificaciones', 'Cuenta', 'clerk', 'Lista tus notificaciones.'),
  route(
    'DELETE',
    '/sena/u/notificaciones/:id',
    'Cuenta',
    'clerk',
    'Borra una notificación de tu cuenta.'
  ),
  route(
    'DELETE',
    '/sena/u/borrar_todas_notificaciones',
    'Cuenta',
    'clerk',
    'Borra todas tus notificaciones.'
  ),
  route(
    'GET',
    '/sena/u/contador_notificaciones',
    'Cuenta',
    'clerk',
    'Cuenta tus notificaciones pendientes.'
  ),
  route('PUT', '/sena/u/marcar_visto', 'Cuenta', 'clerk', 'Marca tus notificaciones como vistas.'),
  route('GET', '/sena/u/favoritos', 'Favoritos', 'clerk', 'Lista tus productos favoritos.'),
  route(
    'POST',
    '/sena/u/agregar_favorito',
    'Favoritos',
    'clerk',
    'Añade un producto a tus favoritos.'
  ),
  route(
    'DELETE',
    '/sena/u/quitar_favorito/:id',
    'Favoritos',
    'clerk',
    'Quita un producto de tus favoritos.'
  ),
  route('GET', '/sena/u/carrito', 'Carrito', 'clerk', 'Consulta tu carrito.'),
  route(
    'PUT',
    '/sena/u/carrito_cantidad',
    'Carrito',
    'clerk',
    'Actualiza la cantidad de un artículo de tu carrito.'
  ),
  route('POST', '/sena/u/agregar_carrito', 'Carrito', 'clerk', 'Añade un producto a tu carrito.'),
  route(
    'DELETE',
    '/sena/u/quitar_carrito/:id',
    'Carrito',
    'clerk',
    'Quita un producto de tu carrito.'
  ),
  route('GET', '/sena/u/direcciones', 'Direcciones', 'clerk', 'Lista tus direcciones de entrega.'),
  route(
    'POST',
    '/sena/u/agregar_direccion',
    'Direcciones',
    'clerk',
    'Guarda una dirección en tu cuenta.'
  ),
  route(
    'PUT',
    '/sena/u/predeterminar_direccion',
    'Direcciones',
    'clerk',
    'Elige tu dirección predeterminada.'
  ),
  route(
    'DELETE',
    '/sena/u/eliminar_direccion/:id',
    'Direcciones',
    'clerk',
    'Borra una de tus direcciones.'
  ),
  route(
    'POST',
    '/sena/stripe_compras/comprar',
    'Compras',
    'clerk',
    'Crea o recupera una sesión Stripe Checkout.',
    'Requiere correo, dirección y stock. Límite de 10 solicitudes por minuto y cuenta.'
  ),
  route('GET', '/sena/u/mis_compras', 'Compras', 'clerk', 'Consulta tu historial de compras.'),
  route(
    'GET',
    '/sena/u/detalle_compra/:id',
    'Compras',
    'clerk',
    'Detalle de un pedido.',
    'Solo el propietario del pedido o un administrador.'
  ),
  route(
    'PUT',
    '/sena/u/marcar_recibido',
    'Compras',
    'clerk',
    'Confirma la recepción de un pedido enviado.',
    'Solo el propietario; ser administrador no permite recibir pedidos ajenos.'
  ),
  route(
    'POST',
    '/sena/p/crear_comentario',
    'Comentarios',
    'clerk',
    'Publica un comentario y una calificación sobre un producto.'
  ),
  route(
    'GET',
    '/sena/u/usuarios',
    'Administración',
    'admin',
    'Lista usuarios, métricas y compras para administración.'
  ),
  route(
    'GET',
    '/sena/pu/productos_admin',
    'Administración',
    'admin',
    'Lista productos, incluidos los que no están publicados.'
  ),
  route(
    'POST',
    '/sena/p/crear_producto',
    'Administración',
    'admin',
    'Crea un producto con imágenes y categorías.'
  ),
  route(
    'GET',
    '/sena/p/detalle_producto_editar/:id',
    'Administración',
    'admin',
    'Obtiene los datos del editor de un producto.'
  ),
  route(
    'PUT',
    '/sena/p/productos/:id',
    'Administración',
    'admin',
    'Edita un producto, sus imágenes y sus categorías.'
  ),
  route(
    'DELETE',
    '/sena/p/productos/:id',
    'Administración',
    'admin',
    'Elimina un producto sin historial de compras.'
  ),
  route('POST', '/sena/p/crear_categoria', 'Administración', 'admin', 'Crea una categoría.'),
  route('DELETE', '/sena/p/categorias/:id', 'Administración', 'admin', 'Borra una categoría.'),
  route(
    'DELETE',
    '/sena/p/borrar_categoria/:id',
    'Administración',
    'admin',
    'Ruta heredada para borrar una categoría.',
    'Admite el prefijo «:» literal que enviaba el frontend anterior.'
  ),
  route(
    'PUT',
    '/sena/u/marcar_enviado',
    'Administración',
    'admin',
    'Marca un pedido válido como enviado.'
  ),
  route(
    'POST',
    '/fastcheckout/compras/stripe',
    'Fastcheckout',
    'public',
    'Checkout de invitado con el catálogo de zapatos del servidor.',
    'No requiere Clerk. Precios validados en el servidor y límite de 60 solicitudes por minuto y origen.'
  ),
  route(
    'POST',
    '/sena/clerk/webhook',
    'Webhooks',
    'clerk-signature',
    'Sincroniza altas, cambios y bajas de usuarios.',
    'Requiere la firma del cuerpo original y admite reintentos sin duplicar eventos.'
  ),
  route(
    'POST',
    '/sena/stripe/webhook',
    'Webhooks',
    'stripe-signature',
    'Procesa confirmaciones y expiraciones de Stripe Checkout.',
    'Requiere la firma del cuerpo original y admite reintentos sin duplicar pedidos.'
  )
]
