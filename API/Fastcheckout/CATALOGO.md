# Catálogo de compras invitadas

`catalog.json` conserva los 28 productos del frontend [JOSY12/FastCheckout](https://github.com/JOSY12/FastCheckout/blob/main/cliente/src/assets/data.js), incluido su cálculo original de precio `parseInt(precio / 10)` y los IDs del 1 al 28.

- Fuente: `cliente/src/assets/data.js`.
- Blob Git de la fuente: `12935f083753ca87089bff2bcd61b94c4bc90200`.
- Snapshot: 11 de noviembre de 2026.
- Moneda actual conservada: USD.

El cliente existente puede seguir enviando `{ compras: [{ id, nombre, precio, img, categoria, cantidad }] }`. La API solo confía en `id` y `cantidad`; resuelve nombre, precio e imagen desde este archivo. La respuesta exitosa sigue siendo la URL de Stripe como string JSON. No exige iniciar sesión ni usa inventario SENA.

Los cambios futuros de catálogo deben coordinarse entre servidor y frontend. Si el cliente envía un producto nuevo que no está en el servidor, la API lo rechaza en lugar de aceptar un precio inventado.

El Origin de retorno debe coincidir exactamente con ALLOWED_ORIGINS/DEPLOY. Las compras anónimas tienen un límite compartido por origen (60/minuto), almacenado en PostgreSQL; no se presenta como un límite por visitante. Puede añadirse una barrera por cliente en el WAF de Vercel según el tráfico real. No se confía en X-Forwarded-For aportado por el cliente.
