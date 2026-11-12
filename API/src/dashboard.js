import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { Router } from 'express'
import { authorizationTypes, routeCatalog } from './route-catalog.js'

const escape = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (char) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
      })[char]
  )
const groups = [...new Set(routeCatalog.map((route) => route.group))]
const cards = groups
  .map(
    (group, index) => `
  <section class="route-group" data-route-group>
    <h3><span class="index">${String(index + 1).padStart(2, '0')}</span>${escape(group)}<span class="group-count">${routeCatalog.filter((route) => route.group === group).length} rutas</span></h3>
    ${routeCatalog
      .filter((route) => route.group === group)
      .map(
        (route) => `
    <article class="route" data-route data-auth="${escape(route.auth)}" data-search="${escape([route.method, route.path, route.group, route.description, route.detail, authorizationTypes[route.auth].label].join(' ').toLowerCase())}">
      <div class="route-main"><span class="method method-${route.method.toLowerCase()}">${route.method}</span><code>${escape(route.path)}</code><button type="button" class="copy-route" data-copy="${escape(route.path)}" aria-label="Copiar ruta ${escape(route.method)} ${escape(route.path)}">Copiar ↗</button></div>
      <div class="route-description"><span class="auth auth-${escape(route.auth)}">${escape(authorizationTypes[route.auth].label)}</span><p>${escape(route.description)}${route.detail ? `<small>${escape(route.detail)}</small>` : ''}</p></div>
    </article>`
      )
      .join('')}
  </section>`
  )
  .join('')
const html = readFileSync(new URL('../public/dashboard/index.html', import.meta.url), 'utf8')
  .replaceAll('{{ROUTE_COUNT}}', routeCatalog.length)
  .replaceAll('{{PUBLIC_COUNT}}', routeCatalog.filter((route) => route.auth === 'public').length)
  .replaceAll('{{GROUP_COUNT}}', groups.length)
  .replace('{{ROUTE_GROUPS}}', cards)
  .replace(
    '{{GROUP_OPTIONS}}',
    groups.map((group) => `<option value="${escape(group)}">${escape(group)}</option>`).join('')
  )

export const dashboard = Router()
dashboard.get('/', (req, res) => res.type('html').send(html))
dashboard.get('/api/routes', (req, res) =>
  res.json({
    name: 'APIGeneral',
    authentication: authorizationTypes,
    routes: routeCatalog
  })
)
dashboard.get('/assets/api/dashboard.css', (req, res) =>
  res.sendFile(fileURLToPath(new URL('../public/dashboard/dashboard.css', import.meta.url)))
)
dashboard.get('/assets/api/dashboard.js', (req, res) =>
  res.sendFile(fileURLToPath(new URL('../public/dashboard/dashboard.js', import.meta.url)))
)
