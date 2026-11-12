BEGIN;
INSERT INTO sena.usuarios (id,nombre,email,apellido,apodo) VALUES
 ('user_buyer','Comprador demo','buyer@example.invalid','Local','comprador'),
 ('user_other','Otro comprador','other@example.invalid','Local','otro'),
 ('user_admin','Administrador demo','admin@example.invalid','Local','admin'),
 ('user_banned','Cuenta suspendida','banned@example.invalid','Local','suspendido')
ON CONFLICT (id) DO NOTHING;
INSERT INTO sena.atributos_usuarios (id,administrador,baneado,rol) VALUES
 ('user_buyer',false,false,'comprador'),('user_other',false,false,'comprador'),
 ('user_admin',true,false,'administrador'),('user_banned',false,true,'comprador')
ON CONFLICT (id) DO NOTHING;
INSERT INTO sena.carritos (id) SELECT id FROM sena.usuarios WHERE id IN ('user_buyer','user_other','user_admin','user_banned') ON CONFLICT DO NOTHING;
INSERT INTO sena.categorias (id,nombre) VALUES ('11111111-1111-4111-8111-111111111111','Demo') ON CONFLICT DO NOTHING;
INSERT INTO sena.productos (id,nombre,precio,stock,estado,descripcion) VALUES
 ('22222222-2222-4222-8222-222222222222','Producto demo local',20,10,'Disponible','Datos ficticios para pruebas locales'),
 ('33333333-3333-4333-8333-333333333333','Producto pendiente',30,3,'Pendiente','Producto no público')
ON CONFLICT DO NOTHING;
INSERT INTO sena.categorias_productos (categoria_id,producto_id) VALUES
 ('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222'),
 ('11111111-1111-4111-8111-111111111111','33333333-3333-4333-8333-333333333333') ON CONFLICT DO NOTHING;
INSERT INTO sena.imagenes_producto (id,producto_id,public_id,url) VALUES
 ('44444444-4444-4444-8444-444444444444','22222222-2222-4222-8222-222222222222','demo/local','https://example.org/demo.png'),
 ('77777777-7777-4777-8777-777777777777','33333333-3333-4333-8333-333333333333','demo/hidden','https://example.org/hidden.png')
ON CONFLICT DO NOTHING;
INSERT INTO sena.direcciones_usuarios (id,usuario_id,nombre_comprador,ciudad,direccion,telefono,codigo_postal,predeterminada) VALUES
 ('55555555-5555-4555-8555-555555555555','user_buyer','Comprador demo','Ciudad demo','Calle ficticia 1','000000001','00000',true),
 ('66666666-6666-4666-8666-666666666666','user_other','Otro comprador','Ciudad demo','Calle ficticia 2','000000002','00000',true)
ON CONFLICT DO NOTHING;
INSERT INTO sena.carritos_productos (carrito_id,producto_id,cantidad) VALUES
 ('user_buyer','22222222-2222-4222-8222-222222222222',1),
 ('user_other','22222222-2222-4222-8222-222222222222',1) ON CONFLICT DO NOTHING;
COMMIT;
