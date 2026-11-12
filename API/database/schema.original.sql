--
-- PostgreSQL database dump
--

\restrict kImSys3h9WdDiR3MXShQlNIGTvsPKPFANhE4Ftf7RpwYGUNdFxfdkJyckpmHXU4

-- Dumped from database version 15.8
-- Dumped by pg_dump version 15.19

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: public; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA public;


--
-- Name: SCHEMA public; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON SCHEMA public IS 'standard public schema';


--
-- Name: sena; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA sena;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: compras; Type: TABLE; Schema: sena; Owner: -
--

CREATE TABLE sena.compras (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    usuario_id text NOT NULL,
    sesion_id_compra text NOT NULL,
    pago_id_compra text,
    estado text NOT NULL,
    fecha_compra timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    recibido boolean DEFAULT false,
    enviado boolean DEFAULT false
);


--
-- Name: compras_usuario; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.compras_usuario AS
 SELECT cp.id,
    cp.usuario_id,
    cp.sesion_id_compra,
    cp.pago_id_compra,
    cp.estado,
    cp.fecha_compra,
        CASE
            WHEN ((cp.fecha_compra)::date = CURRENT_DATE) THEN 'hoy'::text
            WHEN ((cp.fecha_compra)::date = (CURRENT_DATE - '1 day'::interval)) THEN 'ayer'::text
            WHEN ((cp.fecha_compra)::date >= (CURRENT_DATE - '7 days'::interval)) THEN 'esta semana'::text
            WHEN ((cp.fecha_compra)::date >= (CURRENT_DATE - '1 mon'::interval)) THEN 'hace 1 mes'::text
            ELSE 'hace mas de 1 mes'::text
        END AS momento_compra
   FROM sena.compras cp;


--
-- Name: atributos_usuarios; Type: TABLE; Schema: sena; Owner: -
--

CREATE TABLE sena.atributos_usuarios (
    id text NOT NULL,
    administrador boolean DEFAULT false,
    baneado boolean DEFAULT false,
    rol text DEFAULT 'comprador'::text,
    CONSTRAINT atributos_usuarios_rol_check CHECK ((rol = ANY (ARRAY['comprador'::text, 'administrador'::text]))),
    CONSTRAINT rol_valido CHECK ((rol = ANY (ARRAY['comprador'::text, 'administrador'::text, 'vendedor'::text])))
);


--
-- Name: usuarios; Type: TABLE; Schema: sena; Owner: -
--

CREATE TABLE sena.usuarios (
    id text NOT NULL,
    nombre text NOT NULL,
    apellido text,
    apodo text,
    email text NOT NULL,
    fecha_registro timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    foto_perfil text
);


--
-- Name: admin_todos_usuarios; Type: VIEW; Schema: sena; Owner: -
--

CREATE VIEW sena.admin_todos_usuarios AS
 SELECT ((u.nombre || ' '::text) || u.apellido) AS nombre,
    u.email,
    u.apodo,
    au.rol,
    au.baneado,
    au.administrador,
    u.foto_perfil
   FROM (sena.usuarios u
     JOIN sena.atributos_usuarios au ON ((u.id = au.id)));


--
-- Name: carritos; Type: TABLE; Schema: sena; Owner: -
--

CREATE TABLE sena.carritos (
    id text NOT NULL
);


--
-- Name: carritos_productos; Type: TABLE; Schema: sena; Owner: -
--

CREATE TABLE sena.carritos_productos (
    carrito_id text NOT NULL,
    producto_id uuid NOT NULL,
    cantidad integer DEFAULT 1,
    CONSTRAINT carritos_productos_cantidad_check CHECK ((cantidad >= 1))
);


--
-- Name: categorias; Type: TABLE; Schema: sena; Owner: -
--

CREATE TABLE sena.categorias (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    nombre text NOT NULL
);


--
-- Name: categorias_productos; Type: TABLE; Schema: sena; Owner: -
--

CREATE TABLE sena.categorias_productos (
    categoria_id uuid NOT NULL,
    producto_id uuid NOT NULL
);


--
-- Name: comentarios_productos; Type: TABLE; Schema: sena; Owner: -
--

CREATE TABLE sena.comentarios_productos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    producto_id uuid NOT NULL,
    usuario_id text NOT NULL,
    titulo text NOT NULL,
    comentario text NOT NULL,
    calificacion integer DEFAULT 0 NOT NULL,
    fecha_comentario timestamp without time zone DEFAULT CURRENT_TIMESTAMP
);


--
-- Name: imagenes_producto; Type: TABLE; Schema: sena; Owner: -
--

CREATE TABLE sena.imagenes_producto (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    producto_id uuid NOT NULL,
    public_id text NOT NULL,
    url text NOT NULL
);


--
-- Name: productos; Type: TABLE; Schema: sena; Owner: -
--

CREATE TABLE sena.productos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    nombre text NOT NULL,
    estado text DEFAULT 'Disponible'::text NOT NULL,
    precio integer DEFAULT 1,
    stock integer DEFAULT 1,
    descripcion text DEFAULT 'producto en venta'::text,
    fecha_creado timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT estadovalido CHECK ((estado = ANY (ARRAY['Disponible'::text, 'Agotado'::text, 'Pendiente'::text]))),
    CONSTRAINT nombre_producto_valido CHECK ((TRIM(BOTH FROM nombre) <> ''::text)),
    CONSTRAINT preciovalido CHECK ((precio >= 1))
);


--
-- Name: comprar_stripe; Type: VIEW; Schema: sena; Owner: -
--

CREATE VIEW sena.comprar_stripe AS
 SELECT cp.carrito_id,
    p.id,
    p.nombre,
    p.precio,
    cp.cantidad,
    p.descripcion,
    ( SELECT ip.url
           FROM sena.imagenes_producto ip
          WHERE (ip.producto_id = p.id)
         LIMIT 1) AS foto
   FROM (sena.carritos_productos cp
     JOIN sena.productos p ON ((p.id = cp.producto_id)));


--
-- Name: compras_productos; Type: TABLE; Schema: sena; Owner: -
--

CREATE TABLE sena.compras_productos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    sesion_id_compra text NOT NULL,
    producto_id uuid NOT NULL,
    cantidad integer NOT NULL
);


--
-- Name: direcciones_compras; Type: TABLE; Schema: sena; Owner: -
--

CREATE TABLE sena.direcciones_compras (
    id text NOT NULL,
    nombre_comprador text NOT NULL,
    ciudad text NOT NULL,
    direccion text NOT NULL,
    nota text,
    telefono text NOT NULL,
    codigo_postal text NOT NULL
);


--
-- Name: compras_usuario; Type: VIEW; Schema: sena; Owner: -
--

CREATE VIEW sena.compras_usuario AS
 SELECT concat('Nombre Comprador: ', dp.nombre_comprador, ', ', 'Ciudad: ', dp.ciudad, ', ', 'Dirección de entrega: ', dp.direccion, ', ', 'Detalles de envio: ', dp.nota, ', ', 'Teléfono: ', dp.telefono, ', ', 'Código Postal: ', dp.codigo_postal) AS direccion_compra,
    cp.usuario_id,
    cp.sesion_id_compra,
    cp.estado,
    to_char(cp.fecha_compra, 'DD/MM/YYYY HH12:MI:SS AM'::text) AS fecha_compra,
        CASE
            WHEN ((cp.fecha_compra)::date = CURRENT_DATE) THEN 'hoy'::text
            WHEN ((cp.fecha_compra)::date = (CURRENT_DATE - '1 day'::interval)) THEN 'ayer'::text
            WHEN ((cp.fecha_compra)::date >= (CURRENT_DATE - '7 days'::interval)) THEN 'esta semana'::text
            WHEN ((cp.fecha_compra)::date >= (CURRENT_DATE - '1 mon'::interval)) THEN 'hace 1 mes'::text
            ELSE 'hace mas de 1 mes'::text
        END AS momento_compra,
    cp.enviado,
    cp.recibido
   FROM (sena.compras cp
     JOIN sena.direcciones_compras dp ON ((dp.id = cp.sesion_id_compra)))
  ORDER BY (to_char(cp.fecha_compra, 'DD/MM/YYYY HH12:MI:SS AM'::text)) DESC;


--
-- Name: datos_producto; Type: VIEW; Schema: sena; Owner: -
--

CREATE VIEW sena.datos_producto AS
SELECT
    NULL::uuid AS id,
    NULL::text AS nombre,
    NULL::text AS estado,
    NULL::integer AS precio,
    NULL::text AS descripcion,
    NULL::integer AS stock,
    NULL::text[] AS categorias,
    NULL::text[] AS fotos;


--
-- Name: datos_producto_editar; Type: VIEW; Schema: sena; Owner: -
--

CREATE VIEW sena.datos_producto_editar AS
 SELECT p.id,
    p.nombre,
    p.estado,
    p.precio,
    p.descripcion,
    p.stock,
    array_agg(DISTINCT jsonb_build_object('id', c.id, 'nombre', c.nombre)) AS categorias,
    array_agg(DISTINCT jsonb_build_object('url', ip.url, 'public_id', ip.public_id)) AS fotos
   FROM (((sena.productos p
     JOIN sena.imagenes_producto ip ON ((ip.producto_id = p.id)))
     JOIN sena.categorias_productos cp ON ((p.id = cp.producto_id)))
     JOIN sena.categorias c ON ((c.id = cp.categoria_id)))
  GROUP BY p.id, p.nombre, p.estado, p.precio, p.descripcion, p.stock;


--
-- Name: datos_techsells; Type: VIEW; Schema: sena; Owner: -
--

CREATE VIEW sena.datos_techsells AS
 SELECT ( SELECT count(*) AS count
           FROM sena.productos) AS productos,
    ( SELECT sum((p.precio * cp.cantidad)) AS sum
           FROM (sena.productos p
             JOIN sena.compras_productos cp ON ((cp.producto_id = p.id)))) AS dinero_ganado,
    ( SELECT count(*) AS count
           FROM sena.usuarios) AS usuarios,
    ( SELECT count(*) AS count
           FROM sena.compras) AS ordenes;


--
-- Name: detalle_compra; Type: VIEW; Schema: sena; Owner: -
--

CREATE VIEW sena.detalle_compra AS
 SELECT cp.sesion_id_compra,
    p.id,
    p.nombre,
    p.precio,
    cp.cantidad,
    c.recibido,
    c.enviado,
    ( SELECT ip.url
           FROM sena.imagenes_producto ip
          WHERE (ip.producto_id = p.id)
         LIMIT 1) AS imagen
   FROM ((sena.compras_productos cp
     JOIN sena.productos p ON ((cp.producto_id = p.id)))
     JOIN sena.compras c ON ((cp.sesion_id_compra = c.sesion_id_compra)));


--
-- Name: direcciones_usuarios; Type: TABLE; Schema: sena; Owner: -
--

CREATE TABLE sena.direcciones_usuarios (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    usuario_id text NOT NULL,
    nombre_comprador text NOT NULL,
    ciudad text NOT NULL,
    direccion text NOT NULL,
    nota text,
    telefono text NOT NULL,
    codigo_postal text NOT NULL,
    fecha_agregado timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    predeterminada boolean DEFAULT false
);


--
-- Name: favoritos; Type: TABLE; Schema: sena; Owner: -
--

CREATE TABLE sena.favoritos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    usuario_id text NOT NULL,
    producto_id uuid NOT NULL,
    fecha_agregado timestamp without time zone DEFAULT CURRENT_TIMESTAMP
);


--
-- Name: filtrar_producto; Type: VIEW; Schema: sena; Owner: -
--

CREATE VIEW sena.filtrar_producto AS
 SELECT p.id,
    p.nombre,
    p.estado,
    p.precio,
    (COALESCE(avg(cmp.calificacion), (0)::numeric))::numeric(3,2) AS calificacion,
    array_agg(DISTINCT c.nombre) AS categorias,
    ( SELECT ip.url
           FROM sena.imagenes_producto ip
          WHERE (ip.producto_id = p.id)
         LIMIT 1) AS imagen,
        CASE
            WHEN (p.fecha_creado < (CURRENT_DATE - '50 days'::interval)) THEN true
            ELSE false
        END AS nuevo
   FROM (((sena.productos p
     JOIN sena.categorias_productos cp ON ((p.id = cp.producto_id)))
     JOIN sena.categorias c ON ((c.id = cp.categoria_id)))
     LEFT JOIN sena.comentarios_productos cmp ON ((cmp.producto_id = p.id)))
  GROUP BY p.id, p.nombre, p.estado, p.precio, p.fecha_creado;


--
-- Name: mejor_valorados; Type: VIEW; Schema: sena; Owner: -
--

CREATE VIEW sena.mejor_valorados AS
SELECT
    NULL::uuid AS id,
    NULL::integer AS precio,
    NULL::text AS nombre,
    NULL::text AS imagen,
    NULL::numeric(3,2) AS calificacion,
    NULL::boolean AS nuevo;


--
-- Name: notificaciones; Type: TABLE; Schema: sena; Owner: -
--

CREATE TABLE sena.notificaciones (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    usuario_id text NOT NULL,
    titulo text NOT NULL,
    descripcion text NOT NULL,
    visto boolean DEFAULT false,
    fecha_creacion timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    icono text DEFAULT 'https://res.cloudinary.com/rebelion/image/upload/v1748659785/notificacionsinnombre_tc3qfg.png'::text
);


--
-- Name: productos_recientes; Type: VIEW; Schema: sena; Owner: -
--

CREATE VIEW sena.productos_recientes AS
 SELECT subconsulta.id,
    subconsulta.precio,
    subconsulta.nombre,
    subconsulta.imagen,
    subconsulta.calificacion
   FROM ( SELECT p.id,
            p.precio,
            p.nombre,
            ( SELECT ip2.url
                   FROM sena.imagenes_producto ip2
                  WHERE (ip2.producto_id = p.id)
                 LIMIT 1) AS imagen,
            (COALESCE(avg(cmp.calificacion), (0)::numeric))::numeric(3,2) AS calificacion
           FROM (sena.productos p
             LEFT JOIN sena.comentarios_productos cmp ON ((cmp.producto_id = p.id)))
          WHERE ((p.fecha_creado >= (CURRENT_DATE - '100 days'::interval)) AND (p.estado = 'Disponible'::text))
          GROUP BY p.id, p.precio, p.nombre) subconsulta
  ORDER BY (random())
 LIMIT 4;


--
-- Name: solicitar_carrito_usuario; Type: VIEW; Schema: sena; Owner: -
--

CREATE VIEW sena.solicitar_carrito_usuario AS
 SELECT cp.carrito_id,
    p.id,
    p.precio,
    p.nombre,
    p.stock,
    cp.cantidad,
    ( SELECT ip.url
           FROM sena.imagenes_producto ip
          WHERE (ip.producto_id = p.id)
         LIMIT 1) AS imagen
   FROM (sena.carritos_productos cp
     JOIN sena.productos p ON ((cp.producto_id = p.id)));


--
-- Name: todos_comentarios; Type: VIEW; Schema: sena; Owner: -
--

CREATE VIEW sena.todos_comentarios AS
 SELECT cp.producto_id,
    u.nombre,
    u.foto_perfil,
    cp.titulo,
    cp.comentario,
    cp.calificacion,
    to_char(cp.fecha_comentario, 'DD/MM/YYYY HH12:MI:SS AM'::text) AS fecha_comentario
   FROM (sena.comentarios_productos cp
     JOIN sena.usuarios u ON ((u.id = cp.usuario_id)));


--
-- Name: todos_favoritos; Type: VIEW; Schema: sena; Owner: -
--

CREATE VIEW sena.todos_favoritos AS
 SELECT DISTINCT f.usuario_id,
    p.id,
    p.nombre,
    p.precio,
    p.estado,
    ( SELECT ip2.url
           FROM sena.imagenes_producto ip2
          WHERE (ip2.producto_id = p.id)
         LIMIT 1) AS imagen
   FROM (sena.favoritos f
     JOIN sena.productos p ON ((p.id = f.producto_id)));


--
-- Name: usuario_notificaciones; Type: VIEW; Schema: sena; Owner: -
--

CREATE VIEW sena.usuario_notificaciones AS
 SELECT notificaciones.id,
    notificaciones.icono,
    notificaciones.usuario_id,
    notificaciones.titulo,
    notificaciones.descripcion,
    notificaciones.visto,
    to_char(notificaciones.fecha_creacion, 'DD/MM/YYYY HH12:MI:SS AM'::text) AS fecha_creacion,
        CASE
            WHEN ((notificaciones.fecha_creacion)::date = CURRENT_DATE) THEN 'Hoy'::text
            WHEN ((notificaciones.fecha_creacion)::date = (CURRENT_DATE - '1 day'::interval)) THEN 'Ayer'::text
            WHEN ((notificaciones.fecha_creacion)::date >= (CURRENT_DATE - '7 days'::interval)) THEN 'Esta semana'::text
            WHEN ((notificaciones.fecha_creacion)::date >= (CURRENT_DATE - '1 mon'::interval)) THEN 'Este mes'::text
            ELSE 'Hace más de un mes'::text
        END AS fecha_relativa
   FROM sena.notificaciones;


--
-- Name: atributos_usuarios atributos_usuarios_pkey; Type: CONSTRAINT; Schema: sena; Owner: -
--

ALTER TABLE ONLY sena.atributos_usuarios
    ADD CONSTRAINT atributos_usuarios_pkey PRIMARY KEY (id);


--
-- Name: carritos carritos_pkey; Type: CONSTRAINT; Schema: sena; Owner: -
--

ALTER TABLE ONLY sena.carritos
    ADD CONSTRAINT carritos_pkey PRIMARY KEY (id);


--
-- Name: carritos_productos carritos_productos_pkey; Type: CONSTRAINT; Schema: sena; Owner: -
--

ALTER TABLE ONLY sena.carritos_productos
    ADD CONSTRAINT carritos_productos_pkey PRIMARY KEY (carrito_id, producto_id);


--
-- Name: categorias categorias_nombre_key; Type: CONSTRAINT; Schema: sena; Owner: -
--

ALTER TABLE ONLY sena.categorias
    ADD CONSTRAINT categorias_nombre_key UNIQUE (nombre);


--
-- Name: categorias categorias_pkey; Type: CONSTRAINT; Schema: sena; Owner: -
--

ALTER TABLE ONLY sena.categorias
    ADD CONSTRAINT categorias_pkey PRIMARY KEY (id);


--
-- Name: categorias_productos categorias_productos_pkey; Type: CONSTRAINT; Schema: sena; Owner: -
--

ALTER TABLE ONLY sena.categorias_productos
    ADD CONSTRAINT categorias_productos_pkey PRIMARY KEY (categoria_id, producto_id);


--
-- Name: comentarios_productos comentarios_productos_pkey; Type: CONSTRAINT; Schema: sena; Owner: -
--

ALTER TABLE ONLY sena.comentarios_productos
    ADD CONSTRAINT comentarios_productos_pkey PRIMARY KEY (id);


--
-- Name: compras compras_pago_id_compra_key; Type: CONSTRAINT; Schema: sena; Owner: -
--

ALTER TABLE ONLY sena.compras
    ADD CONSTRAINT compras_pago_id_compra_key UNIQUE (pago_id_compra);


--
-- Name: compras compras_pkey; Type: CONSTRAINT; Schema: sena; Owner: -
--

ALTER TABLE ONLY sena.compras
    ADD CONSTRAINT compras_pkey PRIMARY KEY (id);


--
-- Name: compras_productos compras_productos_pkey; Type: CONSTRAINT; Schema: sena; Owner: -
--

ALTER TABLE ONLY sena.compras_productos
    ADD CONSTRAINT compras_productos_pkey PRIMARY KEY (id);


--
-- Name: compras compras_sesion_id_compra_key; Type: CONSTRAINT; Schema: sena; Owner: -
--

ALTER TABLE ONLY sena.compras
    ADD CONSTRAINT compras_sesion_id_compra_key UNIQUE (sesion_id_compra);


--
-- Name: direcciones_usuarios direcciones_usuarios_pkey; Type: CONSTRAINT; Schema: sena; Owner: -
--

ALTER TABLE ONLY sena.direcciones_usuarios
    ADD CONSTRAINT direcciones_usuarios_pkey PRIMARY KEY (id);


--
-- Name: favoritos favoritos_pkey; Type: CONSTRAINT; Schema: sena; Owner: -
--

ALTER TABLE ONLY sena.favoritos
    ADD CONSTRAINT favoritos_pkey PRIMARY KEY (id);


--
-- Name: imagenes_producto imagenes_producto_pkey; Type: CONSTRAINT; Schema: sena; Owner: -
--

ALTER TABLE ONLY sena.imagenes_producto
    ADD CONSTRAINT imagenes_producto_pkey PRIMARY KEY (id);


--
-- Name: notificaciones notificaciones_pkey; Type: CONSTRAINT; Schema: sena; Owner: -
--

ALTER TABLE ONLY sena.notificaciones
    ADD CONSTRAINT notificaciones_pkey PRIMARY KEY (id);


--
-- Name: productos productos_pkey; Type: CONSTRAINT; Schema: sena; Owner: -
--

ALTER TABLE ONLY sena.productos
    ADD CONSTRAINT productos_pkey PRIMARY KEY (id);


--
-- Name: usuarios usuarios_email_key; Type: CONSTRAINT; Schema: sena; Owner: -
--

ALTER TABLE ONLY sena.usuarios
    ADD CONSTRAINT usuarios_email_key UNIQUE (email);


--
-- Name: usuarios usuarios_pkey; Type: CONSTRAINT; Schema: sena; Owner: -
--

ALTER TABLE ONLY sena.usuarios
    ADD CONSTRAINT usuarios_pkey PRIMARY KEY (id);


--
-- Name: datos_producto _RETURN; Type: RULE; Schema: sena; Owner: -
--

CREATE OR REPLACE VIEW sena.datos_producto AS
 SELECT p.id,
    p.nombre,
    p.estado,
    p.precio,
    p.descripcion,
    p.stock,
    array_agg(DISTINCT c.nombre) AS categorias,
    array_agg(DISTINCT ip.url) AS fotos
   FROM (((sena.productos p
     JOIN sena.imagenes_producto ip ON ((ip.producto_id = p.id)))
     JOIN sena.categorias_productos cp ON ((p.id = cp.producto_id)))
     JOIN sena.categorias c ON ((c.id = cp.categoria_id)))
  GROUP BY p.id, p.nombre;


--
-- Name: mejor_valorados _RETURN; Type: RULE; Schema: sena; Owner: -
--

CREATE OR REPLACE VIEW sena.mejor_valorados AS
 SELECT p.id,
    p.precio,
    p.nombre,
    ( SELECT ip2.url
           FROM sena.imagenes_producto ip2
          WHERE (ip2.producto_id = p.id)
         LIMIT 1) AS imagen,
    (COALESCE(avg(cp.calificacion), (0)::numeric))::numeric(3,2) AS calificacion,
        CASE
            WHEN (p.fecha_creado < (CURRENT_DATE - '100 days'::interval)) THEN true
            ELSE false
        END AS nuevo
   FROM (sena.productos p
     LEFT JOIN sena.comentarios_productos cp ON ((p.id = cp.producto_id)))
  GROUP BY p.id, p.precio, p.nombre
 HAVING ((avg(cp.calificacion) >= (4)::numeric) AND (avg(cp.calificacion) <= (5)::numeric))
  ORDER BY (random())
 LIMIT 4;


--
-- Name: atributos_usuarios atributos_usuarios_id_fkey; Type: FK CONSTRAINT; Schema: sena; Owner: -
--

ALTER TABLE ONLY sena.atributos_usuarios
    ADD CONSTRAINT atributos_usuarios_id_fkey FOREIGN KEY (id) REFERENCES sena.usuarios(id) ON DELETE CASCADE;


--
-- Name: carritos carritos_id_fkey; Type: FK CONSTRAINT; Schema: sena; Owner: -
--

ALTER TABLE ONLY sena.carritos
    ADD CONSTRAINT carritos_id_fkey FOREIGN KEY (id) REFERENCES sena.usuarios(id) ON DELETE CASCADE;


--
-- Name: carritos_productos carritos_productos_carrito_id_fkey; Type: FK CONSTRAINT; Schema: sena; Owner: -
--

ALTER TABLE ONLY sena.carritos_productos
    ADD CONSTRAINT carritos_productos_carrito_id_fkey FOREIGN KEY (carrito_id) REFERENCES sena.carritos(id) ON DELETE CASCADE;


--
-- Name: carritos_productos carritos_productos_producto_id_fkey; Type: FK CONSTRAINT; Schema: sena; Owner: -
--

ALTER TABLE ONLY sena.carritos_productos
    ADD CONSTRAINT carritos_productos_producto_id_fkey FOREIGN KEY (producto_id) REFERENCES sena.productos(id) ON DELETE CASCADE;


--
-- Name: categorias_productos categorias_productos_categoria_id_fkey; Type: FK CONSTRAINT; Schema: sena; Owner: -
--

ALTER TABLE ONLY sena.categorias_productos
    ADD CONSTRAINT categorias_productos_categoria_id_fkey FOREIGN KEY (categoria_id) REFERENCES sena.categorias(id) ON DELETE CASCADE;


--
-- Name: categorias_productos categorias_productos_producto_id_fkey; Type: FK CONSTRAINT; Schema: sena; Owner: -
--

ALTER TABLE ONLY sena.categorias_productos
    ADD CONSTRAINT categorias_productos_producto_id_fkey FOREIGN KEY (producto_id) REFERENCES sena.productos(id) ON DELETE CASCADE;


--
-- Name: comentarios_productos comentarios_productos_producto_id_fkey; Type: FK CONSTRAINT; Schema: sena; Owner: -
--

ALTER TABLE ONLY sena.comentarios_productos
    ADD CONSTRAINT comentarios_productos_producto_id_fkey FOREIGN KEY (producto_id) REFERENCES sena.productos(id) ON DELETE CASCADE;


--
-- Name: comentarios_productos comentarios_productos_usuario_id_fkey; Type: FK CONSTRAINT; Schema: sena; Owner: -
--

ALTER TABLE ONLY sena.comentarios_productos
    ADD CONSTRAINT comentarios_productos_usuario_id_fkey FOREIGN KEY (usuario_id) REFERENCES sena.usuarios(id) ON DELETE CASCADE;


--
-- Name: compras_productos compras_productos_producto_id_fkey; Type: FK CONSTRAINT; Schema: sena; Owner: -
--

ALTER TABLE ONLY sena.compras_productos
    ADD CONSTRAINT compras_productos_producto_id_fkey FOREIGN KEY (producto_id) REFERENCES sena.productos(id) ON DELETE CASCADE;


--
-- Name: compras_productos compras_productos_sesion_id_compra_fkey; Type: FK CONSTRAINT; Schema: sena; Owner: -
--

ALTER TABLE ONLY sena.compras_productos
    ADD CONSTRAINT compras_productos_sesion_id_compra_fkey FOREIGN KEY (sesion_id_compra) REFERENCES sena.compras(sesion_id_compra) ON DELETE CASCADE;


--
-- Name: compras compras_usuario_id_fkey; Type: FK CONSTRAINT; Schema: sena; Owner: -
--

ALTER TABLE ONLY sena.compras
    ADD CONSTRAINT compras_usuario_id_fkey FOREIGN KEY (usuario_id) REFERENCES sena.usuarios(id) ON DELETE CASCADE;


--
-- Name: direcciones_compras direcciones_compras_id_fkey; Type: FK CONSTRAINT; Schema: sena; Owner: -
--

ALTER TABLE ONLY sena.direcciones_compras
    ADD CONSTRAINT direcciones_compras_id_fkey FOREIGN KEY (id) REFERENCES sena.compras(sesion_id_compra) ON DELETE CASCADE;


--
-- Name: direcciones_usuarios direcciones_usuarios_usuario_id_fkey; Type: FK CONSTRAINT; Schema: sena; Owner: -
--

ALTER TABLE ONLY sena.direcciones_usuarios
    ADD CONSTRAINT direcciones_usuarios_usuario_id_fkey FOREIGN KEY (usuario_id) REFERENCES sena.usuarios(id) ON DELETE CASCADE;


--
-- Name: favoritos favoritos_producto_id_fkey; Type: FK CONSTRAINT; Schema: sena; Owner: -
--

ALTER TABLE ONLY sena.favoritos
    ADD CONSTRAINT favoritos_producto_id_fkey FOREIGN KEY (producto_id) REFERENCES sena.productos(id) ON DELETE CASCADE;


--
-- Name: favoritos favoritos_usuario_id_fkey; Type: FK CONSTRAINT; Schema: sena; Owner: -
--

ALTER TABLE ONLY sena.favoritos
    ADD CONSTRAINT favoritos_usuario_id_fkey FOREIGN KEY (usuario_id) REFERENCES sena.usuarios(id) ON DELETE CASCADE;


--
-- Name: imagenes_producto imagenes_producto_producto_id_fkey; Type: FK CONSTRAINT; Schema: sena; Owner: -
--

ALTER TABLE ONLY sena.imagenes_producto
    ADD CONSTRAINT imagenes_producto_producto_id_fkey FOREIGN KEY (producto_id) REFERENCES sena.productos(id) ON DELETE CASCADE;


--
-- Name: notificaciones notificaciones_usuario_id_fkey; Type: FK CONSTRAINT; Schema: sena; Owner: -
--

ALTER TABLE ONLY sena.notificaciones
    ADD CONSTRAINT notificaciones_usuario_id_fkey FOREIGN KEY (usuario_id) REFERENCES sena.usuarios(id) ON DELETE CASCADE;


--
-- PostgreSQL database dump complete
--

\unrestrict kImSys3h9WdDiR3MXShQlNIGTvsPKPFANhE4Ftf7RpwYGUNdFxfdkJyckpmHXU4

