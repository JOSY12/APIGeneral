CREATE TABLE sena.guest_checkout_intentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  origen text NOT NULL,
  request_key text NOT NULL,
  articulos jsonb NOT NULL,
  importe_total bigint NOT NULL CHECK (importe_total>0),
  sesion_id text UNIQUE,
  estado text NOT NULL DEFAULT 'creado' CHECK (estado IN ('creado','listo','pagado','expirado')),
  creado_en timestamptz NOT NULL DEFAULT now(),
  UNIQUE (origen,request_key)
);
CREATE TABLE sena.request_limits (
  bucket text PRIMARY KEY,
  solicitudes integer NOT NULL,
  reinicia_en timestamptz NOT NULL
);
ALTER TABLE sena.guest_checkout_intentos ENABLE ROW LEVEL SECURITY;
ALTER TABLE sena.request_limits ENABLE ROW LEVEL SECURITY;
