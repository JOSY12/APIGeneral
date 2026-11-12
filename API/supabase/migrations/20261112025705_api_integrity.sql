-- Reviewed against database/schema.original.sql. Apply locally first.
-- No data is deleted to hide conflicts: duplicate/invalid legacy rows must be reviewed.
CREATE TABLE sena.webhook_eventos (
  proveedor text NOT NULL,
  evento_id text NOT NULL,
  tipo text NOT NULL,
  procesado_en timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (proveedor, evento_id)
);
CREATE TABLE sena.clerk_sync_state (
  usuario_id text PRIMARY KEY,
  modificado_en bigint NOT NULL,
  eliminado boolean NOT NULL DEFAULT false
);
CREATE TABLE sena.checkout_intentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id text NOT NULL REFERENCES sena.usuarios(id),
  request_key text NOT NULL,
  sesion_id text UNIQUE,
  estado text NOT NULL DEFAULT 'creado' CHECK (estado IN ('creado','listo','completado','expirado','fallido','revision')),
  moneda text NOT NULL DEFAULT 'usd',
  importe_total bigint NOT NULL CHECK (importe_total > 0),
  articulos jsonb NOT NULL,
  direccion jsonb NOT NULL,
  email text NOT NULL,
  expira_en timestamptz NOT NULL,
  creado_en timestamptz NOT NULL DEFAULT now(),
  UNIQUE (usuario_id,request_key)
);
CREATE TABLE sena.reservas_stock (
  intento_id uuid NOT NULL REFERENCES sena.checkout_intentos(id),
  producto_id uuid NOT NULL REFERENCES sena.productos(id),
  cantidad integer NOT NULL CHECK (cantidad > 0),
  estado text NOT NULL DEFAULT 'activa' CHECK (estado IN ('activa','consumida','liberada')),
  expira_en timestamptz NOT NULL,
  PRIMARY KEY (intento_id,producto_id)
);
CREATE INDEX reservas_stock_disponibles ON sena.reservas_stock(producto_id,expira_en) WHERE estado='activa';
CREATE INDEX checkout_intentos_pendientes ON sena.checkout_intentos(expira_en) WHERE estado IN ('creado','listo');
CREATE UNIQUE INDEX favoritos_usuario_producto_unique ON sena.favoritos(usuario_id,producto_id);
CREATE UNIQUE INDEX direcciones_usuarios_unica_predeterminada ON sena.direcciones_usuarios(usuario_id) WHERE predeterminada IS TRUE;
CREATE INDEX compras_usuario_fecha ON sena.compras(usuario_id,fecha_compra DESC);
CREATE INDEX notificaciones_usuario_fecha ON sena.notificaciones(usuario_id,fecha_creacion DESC);
ALTER TABLE sena.productos ADD CONSTRAINT productos_stock_no_negativo CHECK (stock IS NOT NULL AND stock >= 0);
ALTER TABLE sena.compras_productos ADD CONSTRAINT compras_productos_cantidad_positiva CHECK (cantidad > 0);
ALTER TABLE sena.comentarios_productos ADD CONSTRAINT comentarios_calificacion_valida CHECK (calificacion BETWEEN 1 AND 5) NOT VALID;
ALTER TABLE sena.compras_productos ADD COLUMN precio_unitario integer, ADD COLUMN nombre_producto text, ADD COLUMN imagen_producto text;
ALTER TABLE sena.compras ADD COLUMN procesada_en timestamptz, ADD COLUMN requiere_revision boolean NOT NULL DEFAULT false;
CREATE OR REPLACE VIEW sena.detalle_compra AS
SELECT cp.sesion_id_compra,p.id,COALESCE(cp.nombre_producto,p.nombre) AS nombre,
       COALESCE(cp.precio_unitario,p.precio) AS precio,cp.cantidad,c.recibido,c.enviado,
       COALESCE(cp.imagen_producto,(SELECT ip.url FROM sena.imagenes_producto ip WHERE ip.producto_id=p.id LIMIT 1)) AS imagen
FROM sena.compras_productos cp JOIN sena.productos p ON p.id=cp.producto_id
JOIN sena.compras c ON c.sesion_id_compra=cp.sesion_id_compra;
CREATE OR REPLACE VIEW sena.datos_techsells AS
SELECT (SELECT count(*) FROM sena.productos) AS productos,
       (SELECT sum(COALESCE(cp.precio_unitario,p.precio)*cp.cantidad) FROM sena.productos p JOIN sena.compras_productos cp ON p.id=cp.producto_id) AS dinero_ganado,
       (SELECT count(*) FROM sena.usuarios) AS usuarios,
       (SELECT count(*) FROM sena.compras) AS ordenes;
-- Supabase Data API is not this application's auth boundary (Clerk + server PG).
-- Private tables have no browser grants or policies. The server owner retains access.
DO $$
DECLARE table_name text;
BEGIN
  FOR table_name IN SELECT tablename FROM pg_tables WHERE schemaname='sena' LOOP
    EXECUTE format('ALTER TABLE sena.%I ENABLE ROW LEVEL SECURITY',table_name);
  END LOOP;
END $$;
REVOKE ALL ON public.compras_usuario FROM PUBLIC;
ALTER VIEW public.compras_usuario SET (security_invoker=true);
DO $$
DECLARE role_name text;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon','authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname=role_name) THEN
      EXECUTE format('REVOKE ALL ON public.compras_usuario FROM %I',role_name);
      EXECUTE format('REVOKE ALL ON SCHEMA sena FROM %I',role_name);
      EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA sena FROM %I',role_name);
    END IF;
  END LOOP;
END $$;
