import { Router } from 'express'
import { requireSignedIn, requireActiveUser, requireAdmin } from '../../src/auth.js'
import { validateId } from '../../src/validation.js'
import {
  categorias,
  comentarios_producto,
  detalle_producto,
  landing_page_productos,
  listar_productos,
  listar_productos_admin
} from '../Controllers/Productos_control.js'

const rutaspublicas = Router()

rutaspublicas.get('/productos', listar_productos)
rutaspublicas.get(
  '/productos_admin',
  requireSignedIn,
  requireActiveUser,
  requireAdmin,
  listar_productos_admin
)

rutaspublicas.get('/inicio_landing_page', landing_page_productos)

rutaspublicas.get('/productos/:id', validateId, detalle_producto)
rutaspublicas.get('/categorias', categorias)
rutaspublicas.get('/comentarios/:id', validateId, comentarios_producto)

export default rutaspublicas
