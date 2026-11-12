-- Historical purchases must survive product/user maintenance.
ALTER TABLE sena.compras_productos DROP CONSTRAINT compras_productos_producto_id_fkey;
ALTER TABLE sena.compras_productos ADD CONSTRAINT compras_productos_producto_id_fkey
  FOREIGN KEY (producto_id) REFERENCES sena.productos(id) ON DELETE RESTRICT;
ALTER TABLE sena.compras DROP CONSTRAINT compras_usuario_id_fkey;
ALTER TABLE sena.compras ADD CONSTRAINT compras_usuario_id_fkey
  FOREIGN KEY (usuario_id) REFERENCES sena.usuarios(id) ON DELETE RESTRICT;
