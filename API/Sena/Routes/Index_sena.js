import { Router } from 'express'
import rutasusuarios from './Rutas_usuarios.js'
import rutasproductos from './Rutas_productos.js'
import { requireSignedIn, requireActiveUser } from '../../src/auth.js'
import rutasstripe from './Rutas_stripe.js'
import rutaspublicas from './Rutas_publicas.js'
const senaindex = Router()
// ruta que enlanza usuarios de sena
senaindex.use('/u', requireSignedIn, requireActiveUser, rutasusuarios)
senaindex.use('/p', requireSignedIn, requireActiveUser, rutasproductos)
senaindex.use('/pu', rutaspublicas)
senaindex.use('/stripe_compras', requireSignedIn, requireActiveUser, rutasstripe)
export default senaindex
