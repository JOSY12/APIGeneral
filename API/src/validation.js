import { z } from 'zod'
import { HttpError } from './http.js'
export const uuid = z.uuid()
const text = (max = 200) => z.string().trim().min(1).max(max)
export const productSchema = z.object({
  nombre: text(150).min(4),
  precio: z.number().int().min(1).max(10000000),
  estado: z.enum(['Disponible', 'Agotado', 'Pendiente']),
  stock: z.number().int().min(0).max(10000000),
  descripcion: text(10000),
  fotos: z
    .array(
      z.object({
        public_id: text(500),
        url: z.url().refine((v) => v.startsWith('https://'), 'La imagen debe usar HTTPS')
      })
    )
    .min(1)
    .max(20),
  categorias: z
    .array(z.object({ id: uuid }))
    .min(1)
    .max(20)
})
export const addressSchema = z.object({
  nombre_comprador: text(),
  ciudad: text(),
  direccion: text(500),
  nota: z.string().trim().max(1000).nullable().optional(),
  codigo_postal: text(30),
  telefono: text(40),
  predeterminada: z.boolean().default(false)
})
export const commentSchema = z.object({
  titulo: text(150),
  comentario: text(5000),
  producto_id: uuid,
  calificacion: z.number().int().min(1).max(5)
})
export const profileSchema = z.object({
  nombre: text(150),
  apellido: z.string().trim().max(150).nullable().optional(),
  apodo: z.string().trim().max(150).nullable().optional()
})
export const categorySchema = z.object({ nombre: text(100) })
export const cartSchema = z.object({
  idproducto: uuid,
  cantidad: z.number().int().min(1).max(10000).optional()
})
export function parse(schema, value) {
  const result = schema.safeParse(value)
  if (!result.success)
    throw new HttpError(
      400,
      result.error.issues.map((i) => (i.path.join('.') || 'datos') + ': ' + i.message).join('; '),
      'VALIDATION_ERROR'
    )
  return result.data
}
export function validate(schema, source = 'body') {
  return (req, res, next) => {
    req.validated = parse(schema, req[source])
    next()
  }
}
export function validateId(req, res, next) {
  parse(uuid, req.params.id)
  next()
}
