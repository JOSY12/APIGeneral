export function assertLocalDatabase(connection, expectedDatabase) {
  const url = new URL(connection)
  if (
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
    decodeURIComponent(url.pathname.slice(1)) !== expectedDatabase
  ) {
    throw new Error('Operación permitida solo en la base local dedicada: ' + expectedDatabase)
  }
  return url
}
