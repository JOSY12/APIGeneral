# Diagrama del esquema exportado

Estructura observada en Supabase antes de la actualización; sin filas ni datos personales. Las migraciones posteriores añaden reservas e idempotencia. El SQL restaurable está en [schema.sql](schema.sql), y el volcado exacto en [schema.original.sql](schema.original.sql).

```mermaid
erDiagram
  sena_compras {
    uuid id PK
    text usuario_id FK
    text sesion_id_compra
    text pago_id_compra
    text estado
    timestamp fecha_compra
    bool recibido
    bool enviado
  }
  sena_atributos_usuarios {
    text id PK,FK
    bool administrador
    bool baneado
    text rol
  }
  sena_usuarios {
    text id PK
    text nombre
    text apellido
    text apodo
    text email
    timestamp fecha_registro
    text foto_perfil
  }
  sena_carritos {
    text id PK,FK
  }
  sena_carritos_productos {
    text carrito_id PK,FK
    uuid producto_id PK,FK
    int4 cantidad
  }
  sena_categorias {
    uuid id PK
    text nombre
  }
  sena_categorias_productos {
    uuid categoria_id PK,FK
    uuid producto_id PK,FK
  }
  sena_comentarios_productos {
    uuid id PK
    uuid producto_id FK
    text usuario_id FK
    text titulo
    text comentario
    int4 calificacion
    timestamp fecha_comentario
  }
  sena_imagenes_producto {
    uuid id PK
    uuid producto_id FK
    text public_id
    text url
  }
  sena_productos {
    uuid id PK
    text nombre
    text estado
    int4 precio
    int4 stock
    text descripcion
    timestamp fecha_creado
  }
  sena_compras_productos {
    uuid id PK
    text sesion_id_compra FK
    uuid producto_id FK
    int4 cantidad
  }
  sena_favoritos {
    uuid id PK
    text usuario_id FK
    uuid producto_id FK
    timestamp fecha_agregado
  }
  sena_notificaciones {
    uuid id PK
    text usuario_id FK
    text titulo
    text descripcion
    bool visto
    timestamp fecha_creacion
    text icono
  }
  sena_direcciones_compras {
    text id FK
    text nombre_comprador
    text ciudad
    text direccion
    text nota
    text telefono
    text codigo_postal
  }
  sena_direcciones_usuarios {
    uuid id PK
    text usuario_id FK
    text nombre_comprador
    text ciudad
    text direccion
    text nota
    text telefono
    text codigo_postal
    timestamp fecha_agregado
    bool predeterminada
  }
  sena_compras ||--o{ sena_direcciones_compras : direcciones_compras_id_fkey
  sena_compras ||--o{ sena_compras_productos : compras_productos_sesion_id_compra_fkey
  sena_usuarios ||--o{ sena_compras : compras_usuario_id_fkey
  sena_usuarios ||--o| sena_atributos_usuarios : atributos_usuarios_id_fkey
  sena_usuarios ||--o{ sena_direcciones_usuarios : direcciones_usuarios_usuario_id_fkey
  sena_usuarios ||--o| sena_carritos : carritos_id_fkey
  sena_usuarios ||--o{ sena_comentarios_productos : comentarios_productos_usuario_id_fkey
  sena_usuarios ||--o{ sena_favoritos : favoritos_usuario_id_fkey
  sena_usuarios ||--o{ sena_notificaciones : notificaciones_usuario_id_fkey
  sena_carritos ||--o{ sena_carritos_productos : carritos_productos_carrito_id_fkey
  sena_productos ||--o{ sena_carritos_productos : carritos_productos_producto_id_fkey
  sena_categorias ||--o{ sena_categorias_productos : categorias_productos_categoria_id_fkey
  sena_productos ||--o{ sena_categorias_productos : categorias_productos_producto_id_fkey
  sena_productos ||--o{ sena_comentarios_productos : comentarios_productos_producto_id_fkey
  sena_productos ||--o{ sena_imagenes_producto : imagenes_producto_producto_id_fkey
  sena_productos ||--o{ sena_compras_productos : compras_productos_producto_id_fkey
  sena_productos ||--o{ sena_favoritos : favoritos_producto_id_fkey
```

Las vistas están definidas en el volcado SQL; no se muestran como tablas en este diagrama.
