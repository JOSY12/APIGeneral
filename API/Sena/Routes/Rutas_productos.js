import { Router } from 'express'
import { requireAdmin } from '../../src/auth.js'
import {
  validate,
  validateId,
  productSchema,
  categorySchema,
  commentSchema
} from '../../src/validation.js'

import {
  agregar_producto,
  borrar_categoria,
  crear_categoria,
  editar_producto,
  eliminar_producto,
  crear_comentario,
  detalle_producto_editar
} from '../Controllers/Productos_control.js'
const rutasproductos = Router()
// productos
rutasproductos.post('/crear_producto', requireAdmin, validate(productSchema), agregar_producto)
rutasproductos.get(
  '/detalle_producto_editar/:id',
  requireAdmin,
  validateId,
  detalle_producto_editar
)
rutasproductos
  .route('/productos/:id')
  .delete(requireAdmin, validateId, eliminar_producto)
  .put(requireAdmin, validateId, validate(productSchema), editar_producto)
// categorias de productos
rutasproductos.post('/crear_categoria', requireAdmin, validate(categorySchema), crear_categoria)
rutasproductos.delete('/categorias/:id', requireAdmin, validateId, borrar_categoria)
// Legacy frontend includes a literal colon in this URL.
rutasproductos.delete(
  '/borrar_categoria/:id',
  requireAdmin,
  (req, res, next) => {
    req.params.id = req.params.id.replace(/^:/, '')
    next()
  },
  validateId,
  borrar_categoria
)
// comentarios de productos
rutasproductos.post('/crear_comentario', validate(commentSchema), crear_comentario)

export default rutasproductos
