const search = document.querySelector('#route-search')
const groupSelect = document.querySelector('#route-group')
const rows = [...document.querySelectorAll('[data-route]')]
const groups = [...document.querySelectorAll('[data-route-group]')]
const filters = [...document.querySelectorAll('[data-filter]')]
let selected = 'all'
const normalize = (text) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

function filterRoutes() {
  const query = normalize(search.value.trim())
  let count = 0
  for (const group of groups) {
    const matchesGroup =
      !groupSelect.value || group.querySelector('h3').textContent.includes(groupSelect.value)
    let visible = 0
    for (const row of group.querySelectorAll('[data-route]')) {
      const auth = row.dataset.auth
      const matchesAuth =
        selected === 'all' ||
        auth === selected ||
        (selected === 'webhooks' && auth.endsWith('-signature'))
      row.hidden = !matchesGroup || !matchesAuth || !normalize(row.dataset.search).includes(query)
      if (!row.hidden) visible++
    }
    group.hidden = visible === 0
    count += visible
  }
  document.querySelector('#route-results').textContent = `${count} de ${rows.length} rutas`
  document.querySelector('#empty-routes').hidden = count > 0
}
search.addEventListener('input', filterRoutes)
groupSelect.addEventListener('change', filterRoutes)
for (const button of filters)
  button.addEventListener('click', () => {
    selected = button.dataset.filter
    for (const filter of filters) {
      const active = filter === button
      filter.classList.toggle('active', active)
      filter.setAttribute('aria-pressed', String(active))
    }
    filterRoutes()
  })
document.querySelector('#reset-filters').addEventListener('click', () => {
  search.value = ''
  groupSelect.value = ''
  filters[0].click()
  search.focus()
})
document.querySelector('#route-list').addEventListener('click', async (event) => {
  const button = event.target.closest('[data-copy]')
  if (!button) return
  const feedback = document.querySelector('#copy-feedback')
  try {
    await navigator.clipboard.writeText(button.dataset.copy)
    feedback.textContent = `Ruta copiada: ${button.dataset.copy}`
  } catch {
    feedback.textContent = `Copia esta ruta: ${button.dataset.copy}`
  }
})

const refresh = document.querySelector('#refresh-status')
function showStatus(id, state, title, note) {
  const element = document.querySelector(`#${id}-status`)
  element.dataset.state = state
  element.replaceChildren(document.createTextNode(title))
  const dot = document.createElement('span')
  dot.className = 'status-dot'
  element.append(dot)
  document.querySelector(`#${id}-note`).textContent = note
}
async function checkStatus() {
  refresh.disabled = true
  showStatus('api', 'pending', 'COMPROBANDO', 'Consultando la disponibilidad de la API…')
  showStatus('db', 'pending', 'COMPROBANDO', 'Consultando la conexión a PostgreSQL…')
  await Promise.allSettled([
    (async () => {
      try {
        const response = await fetch('/health', {
          cache: 'no-store',
          signal: AbortSignal.timeout(12000)
        })
        const data = await response.json()
        if (!response.ok || data.status !== 'ok') throw new Error('unavailable')
        showStatus(
          'api',
          'ok',
          'OPERATIVA',
          'La API responde. Este panel no depende de la base de datos.'
        )
      } catch {
        showStatus(
          'api',
          'error',
          'SIN RESPUESTA',
          'No se pudo comprobar la API. Revisa tu conexión e inténtalo otra vez.'
        )
      }
    })(),
    (async () => {
      try {
        const response = await fetch('/ready', {
          cache: 'no-store',
          signal: AbortSignal.timeout(12000)
        })
        const data = await response.json()
        if (!response.ok || data.status !== 'ok') throw new Error('unavailable')
        showStatus(
          'db',
          'ok',
          'CONECTADA',
          'PostgreSQL responde. Los servicios de datos están disponibles.'
        )
      } catch {
        showStatus(
          'db',
          'error',
          'NO DISPONIBLE',
          'Puede haber una pausa o un problema de conexión. Las rutas con datos pueden fallar; la documentación sigue accesible.'
        )
      }
    })()
  ])
  document.querySelector('#checked-at').textContent =
    `Consultado a las ${new Date().toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`
  refresh.disabled = false
}
refresh.addEventListener('click', checkStatus)
void checkStatus()
