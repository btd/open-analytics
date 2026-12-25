import { createServer } from 'node:http'
import { readFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { once } from 'node:events'
import { DatabaseSync } from 'node:sqlite'
import assert from 'node:assert/strict'
import { createCollector } from '@open-analytics/server-node'
import { resolveProjects } from '@open-analytics/core'
import { definitions } from '../examples/projects.ts'

const db = new DatabaseSync(':memory:')
const collector = createCollector(resolveProjects(definitions), db, undefined, { LOCAL_DEMO: 'true' })
let requests = 0
collector.on('request', () => {
  requests++
})
const profile = mkdtempSync(join(tmpdir(), 'open-analytics-'))
const listen = async (server) => {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return 'http://127.0.0.1:' + server.address().port
}
const origin = await listen(collector)
const page = createServer((req, res) => {
  const files = [
    '/clients/browser/dist/index.js',
    '/core/dist/client.js',
    '/core/dist/index.js',
    '/core/dist/validate.js'
  ]
  if (files.includes(req.url)) {
    res.writeHead(200, { 'Content-Type': 'text/javascript' })
    res.end(readFileSync('.' + req.url))
    return
  }
  res.writeHead(200, { 'Content-Type': 'text/html' })
  res.end(`<!doctype html><body>
  <script type="importmap">{"imports":{"@open-analytics/core/client":"/core/dist/client.js"}}</script>
  <script type="module">
    import {createClient} from '/clients/browser/dist/index.js'
    const {count} = createClient({ origin: '${origin}', projects: ${JSON.stringify(definitions)} })
    const send = optedIn => count({optedIn, project: 'example-editor',
      event: 'build', attributes: {trigger: 'manual'}})
    const results = [await send(false), await send(true)]
    Object.defineProperty(navigator, 'globalPrivacyControl', { value: true, configurable: true })
    results.push(await send(true))
    Object.defineProperty(navigator, 'globalPrivacyControl', { value: false })
    Object.defineProperty(navigator, 'doNotTrack', { value: '1' })
    results.push(await send(true))
    document.body.textContent = JSON.stringify(results)
  </script></body>`)
})
try {
  const site = await listen(page)
  const { stdout } = await promisify(execFile)(
    process.env.CHROME || 'google-chrome',
    [
      '--headless',
      '--disable-background-networking',
      '--no-first-run',
      '--user-data-dir=' + profile,
      '--dump-dom',
      '--virtual-time-budget=3000',
      site
    ],
    { timeout: 15000 }
  )
  assert.ok(stdout.includes('[false,true,false,false]'), stdout)
  assert.equal(requests, 1, 'only the opted-in event without privacy signals should reach the collector')
  assert.equal(db.prepare('SELECT sum(total) AS n FROM counts').get().n, 1)
  console.log('Chrome consent and cross-origin checks passed')
} finally {
  page.close()
  collector.close()
  db.close()
  rmSync(profile, { recursive: true, force: true })
}
