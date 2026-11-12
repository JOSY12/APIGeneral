import { createHash } from 'node:crypto'
export async function anonymizeUser(client, id) {
  // Existing cascade FKs would otherwise destroy historical paid orders.
  await client.query('SELECT id FROM sena.usuarios WHERE id=$1 FOR UPDATE', [id])
  await client.query('DELETE FROM sena.carritos WHERE id=$1', [id])
  await client.query('DELETE FROM sena.favoritos WHERE usuario_id=$1', [id])
  await client.query('DELETE FROM sena.direcciones_usuarios WHERE usuario_id=$1', [id])
  await client.query('DELETE FROM sena.notificaciones WHERE usuario_id=$1', [id])
  await client.query('DELETE FROM sena.atributos_usuarios WHERE id=$1', [id])
  const alias = createHash('sha256').update(id).digest('hex')
  await client.query(
    'UPDATE sena.usuarios SET nombre=$1,apellido=NULL,apodo=NULL,email=$2,foto_perfil=NULL WHERE id=$3',
    ['Usuario eliminado', 'deleted+' + alias + '@deleted.invalid', id]
  )
}
