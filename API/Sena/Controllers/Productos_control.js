import { DBPostgres, transaction } from '../../BDPostgres.js'
import { getIdentity } from '../../src/auth.js'
import { HttpError, safeErrorResponse } from '../../src/http.js'
import { parse, productSchema, categorySchema, commentSchema } from '../../src/validation.js'

const handle = (work) => async (req, res) => {
  try {
    return await work(req, res)
  } catch (error) {
    return safeErrorResponse(req, res, error)
  }
}
async function saveRelations(client, id, fotos, categorias) {
  for (const foto of fotos)
    await client.query(
      'INSERT INTO sena.imagenes_producto (producto_id,public_id,url) VALUES ($1,$2,$3)',
      [id, foto.public_id, foto.url]
    )
  for (const category of categorias)
    await client.query(
      'INSERT INTO sena.categorias_productos (categoria_id,producto_id) VALUES ($1,$2)',
      [category.id, id]
    )
}
export const agregar_producto = handle(async (req, res) => {
  const p = req.validated || parse(productSchema, req.body)
  const id = await transaction(async (client) => {
    const { rows } = await client.query(
      'INSERT INTO sena.productos (nombre,precio,estado,stock,descripcion) VALUES ($1,$2,$3,$4,$5) RETURNING id',
      [p.nombre, p.precio, p.estado, p.stock, p.descripcion]
    )
    await saveRelations(client, rows[0].id, p.fotos, p.categorias)
    return rows[0].id
  })
  return res.status(200).json({ exito: 'exito', id })
})

function filters(query) {
  const page = query.Pagina === undefined ? 1 : Number(query.Pagina)
  const name = query.Nombre || ''
  const low = query.Minimo === undefined || query.Minimo === '' ? null : Number(query.Minimo)
  const high = query.Maximo === undefined || query.Maximo === '' ? null : Number(query.Maximo)
  if (
    !Number.isInteger(page) ||
    page < 1 ||
    page > 10000 ||
    typeof name !== 'string' ||
    name.length > 150 ||
    [low, high].some((v) => v !== null && (!Number.isFinite(v) || v < 0)) ||
    (low !== null && high !== null && low > high)
  ) {
    throw new HttpError(400, 'Filtros o página inválidos')
  }
  const raw = query['Categorias[]'] || []
  const categories = Array.isArray(raw) ? raw : [raw]
  if (categories.length > 20) throw new HttpError(400, 'Demasiadas categorías')
  if (categories.some((name) => typeof name !== 'string' || !name.trim() || name.length > 100))
    throw new HttpError(400, 'Categoría inválida')
  return { page, values: [name || null, categories.length ? categories : null, low, high] }
}
async function list(req, res, admin) {
  const { page, values } = filters(req.query)
  const condition =
    "(nombre ILIKE '%' || COALESCE($1, '') || '%' OR $1 IS NULL) AND (categorias && $2::text[] OR $2 IS NULL) AND (precio >= $3 OR $3 IS NULL) AND (precio <= $4 OR $4 IS NULL)" +
    (admin ? '' : " AND estado = 'Disponible'")
  const { rows: Productos } = await DBPostgres.query(
    'SELECT * FROM sena.filtrar_producto WHERE ' +
      condition +
      ' ORDER BY precio DESC, id LIMIT $5 OFFSET $6',
    [...values, 20, (page - 1) * 20]
  )
  const { rows } = await DBPostgres.query(
    'SELECT COUNT(*) FROM sena.filtrar_producto WHERE ' + condition,
    values
  )
  if (!Productos.length) return res.status(200).json({ error: 'No hay productos disponibles' })
  return res
    .status(200)
    .json({ Productos, totalPaginas: Math.ceil(Number(rows[0].count) / 20), Pagina: page })
}
export const listar_productos = handle((req, res) => list(req, res, false))
export const listar_productos_admin = handle((req, res) => list(req, res, true))
export const landing_page_productos = handle(async (req, res) => {
  const recent = await DBPostgres.query('SELECT * FROM sena.productos_recientes')
  const rated = await DBPostgres.query('SELECT * FROM sena.mejor_valorados')
  if (!recent.rows.length && !rated.rows.length)
    return res.status(200).json({ error: 'No hay productos disponibles' })
  return res.status(200).json({ Recientes: recent.rows, Valorados: rated.rows })
})
export const detalle_producto = handle(async (req, res) => {
  const { rows } = await DBPostgres.query(
    "SELECT * FROM sena.datos_producto WHERE id = $1 AND estado = 'Disponible'",
    [req.params.id]
  )
  if (!rows.length) throw new HttpError(404, 'No hay productos')
  return res.status(200).json({ producto: rows })
})
export const detalle_producto_editar = handle(async (req, res) => {
  const { rows } = await DBPostgres.query(
    'SELECT * FROM sena.datos_producto_editar WHERE id = $1',
    [req.params.id]
  )
  if (!rows.length) throw new HttpError(404, 'No hay productos')
  return res.status(200).json({ producto: rows })
})
export const comentarios_producto = handle(async (req, res) => {
  const product = await DBPostgres.query(
    "SELECT id FROM sena.productos WHERE id = $1 AND estado = 'Disponible'",
    [req.params.id]
  )
  if (!product.rowCount) throw new HttpError(404, 'No hay productos')
  const { rows } = await DBPostgres.query(
    'SELECT * FROM sena.todos_comentarios WHERE producto_id = $1 ORDER BY fecha_comentario DESC LIMIT 100',
    [req.params.id]
  )
  return res.status(200).json({ comentarios: rows })
})
export const editar_producto = handle(async (req, res) => {
  const p = req.validated || parse(productSchema, req.body)
  await transaction(async (client) => {
    const result = await client.query(
      'UPDATE sena.productos SET nombre=$1,precio=$2,estado=$3,stock=$4,descripcion=$5 WHERE id=$6 RETURNING id',
      [p.nombre, p.precio, p.estado, p.stock, p.descripcion, req.params.id]
    )
    if (!result.rowCount) throw new HttpError(404, 'Producto no encontrado')
    await client.query('DELETE FROM sena.imagenes_producto WHERE producto_id=$1', [req.params.id])
    await client.query('DELETE FROM sena.categorias_productos WHERE producto_id=$1', [
      req.params.id
    ])
    await saveRelations(client, req.params.id, p.fotos, p.categorias)
  })
  return res.status(200).json({ exito: 'exito' })
})
export const eliminar_producto = handle(async (req, res) => {
  // The old FK cascades into purchase items: never erase a sold product's history.
  await transaction(async (client) => {
    const product = await client.query('SELECT id FROM sena.productos WHERE id=$1 FOR UPDATE', [
      req.params.id
    ])
    if (!product.rowCount) throw new HttpError(404, 'Producto no encontrado')
    const sold = await client.query(
      'SELECT 1 FROM sena.compras_productos WHERE producto_id=$1 LIMIT 1',
      [req.params.id]
    )
    if (sold.rowCount)
      throw new HttpError(
        409,
        'El producto tiene compras históricas; cambia su estado en lugar de borrarlo'
      )
    await client.query('DELETE FROM sena.productos WHERE id=$1', [req.params.id])
  })
  return res.status(200).json({ exito: 'exito' })
})
export const crear_categoria = handle(async (req, res) => {
  const { nombre } = req.validated || parse(categorySchema, req.body)
  const result = await DBPostgres.query(
    'INSERT INTO sena.categorias (nombre) VALUES ($1) ON CONFLICT (nombre) DO NOTHING RETURNING id',
    [nombre]
  )
  if (!result.rowCount) throw new HttpError(400, 'ya existe esta categoria')
  return res.status(200).json({ Exito: 'Categoria creada exitosamente' })
})
export const categorias = handle(async (req, res) => {
  const { rows } = await DBPostgres.query('SELECT * FROM sena.categorias ORDER BY nombre')
  return res.status(200).json(rows)
})
export const borrar_categoria = handle(async (req, res) => {
  const result = await DBPostgres.query('DELETE FROM sena.categorias WHERE id=$1 RETURNING id', [
    req.params.id
  ])
  if (!result.rowCount) throw new HttpError(404, 'Categoría no encontrada')
  return res.status(200).json({ Exito: 'Categoria eliminada exitosamente' })
})
export const crear_comentario = handle(async (req, res) => {
  const c = req.validated || parse(commentSchema, req.body)
  await DBPostgres.query(
    'INSERT INTO sena.comentarios_productos (producto_id,usuario_id,titulo,comentario,calificacion) VALUES ($1,$2,$3,$4,$5)',
    [c.producto_id, getIdentity(req).userId, c.titulo, c.comentario, c.calificacion]
  )
  return res.status(200).json({ exit: 'exito' })
})
