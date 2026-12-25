import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { resolveProjects, type ProjectDefinitions } from '@open-analytics/core'

function link(input: unknown): string {
  assert(typeof input === 'string', 'Expected a public HTTPS link')
  const url = new URL(input)
  assert(
    url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash,
    'Use a public HTTPS URL without credentials, query or fragment'
  )
  return url.href
}

// Copy only the public fields we recognize. Never archive arbitrary server responses.
export function snapshot(origin: string, catalog: unknown) {
  assert(catalog && typeof catalog === 'object' && 'deployment' in catalog)
  assert(catalog.deployment && typeof catalog.deployment === 'object')
  const d = catalog.deployment as Record<string, unknown>
  assert(d.state === 'enabled' || d.state === 'paused', 'Expected a disclosed production deployment')
  assert(d.adapter === 'node' || d.adapter === 'cloudflare')
  const source = link(d.source)
  const revision = new URL(source).pathname.split('/').filter(Boolean).at(-1)
  assert(
    revision && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(revision),
    'SOURCE_URL must end in a full Git commit SHA'
  )
  const fields: Record<string, string> = {}
  for (const key of ['operator', 'contact', 'hosting', 'logs', 'backups']) {
    const value = d[key]
    assert(typeof value === 'string' && value.trim(), 'Missing disclosure: ' + key)
    fields[key] = value
  }
  if (d.adapter === 'cloudflare') {
    assert(typeof d.versionId === 'string' && d.versionId, 'Enable the Worker version metadata binding')
    fields.versionId = d.versionId
  }
  return {
    origin,
    revision,
    source,
    run: link(d.run),
    history: link(d.history),
    adapter: d.adapter,
    state: d.state,
    ...fields
  }
}

function liveCatalog(catalog: unknown) {
  assert(catalog && typeof catalog === 'object')
  return Object.fromEntries(
    ['projects', 'retention', 'projectInfo'].map((key) => {
      assert(Object.hasOwn(catalog, key), 'Missing public field: ' + key)
      return [key, Reflect.get(catalog, key)]
    })
  )
}

export function record(origin: string, catalog: unknown, head: string, projects: ProjectDefinitions) {
  const { catalog: projectCatalog } = resolveProjects(projects)
  const entry = snapshot(origin, catalog)
  assert.equal(entry.revision, head, 'Check out the exact deployed revision before recording')
  assert.deepEqual(liveCatalog(catalog), projectCatalog, 'Live project definitions differ from checkout')
  return { ...entry, ...projectCatalog }
}

export function timestamp(value: unknown, field: string) {
  assert(
    typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value),
    'Invalid ' + field
  )
  const time = Date.parse(value)
  assert(
    Number.isFinite(time) &&
      new Date(time).toISOString() === (value.length === 20 ? value.slice(0, -1) + '.000Z' : value),
    'Invalid ' + field
  )
  return time
}

export function verify(origin: string, catalog: unknown, entries: Record<string, unknown>[]) {
  const latest = entries.findLast((entry) => entry.origin === origin)
  assert(latest, 'No observation for this origin in the selected history')
  const { observedAt, ...expected } = latest
  assert(timestamp(observedAt, 'observedAt') <= Date.now(), 'Future observation')
  assert.deepEqual({ ...snapshot(origin, catalog), ...liveCatalog(catalog) }, expected)
  return observedAt
}

export async function readPublicJson(url: URL) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(10000),
    redirect: 'error',
    cache: 'no-store'
  })
  assert.equal(response.status, 200)
  return response.json()
}

export async function main() {
  const [, , mode, input, source] = process.argv
  assert(input && (mode === 'record' || mode === 'verify'), 'Specify the collector HTTPS origin')
  const url = new URL(link(input))
  assert.equal(url.pathname, '/')
  const path = pathToFileURL('docs/deployments.json')
  const historyUrl = mode === 'verify' ? source : undefined
  const entries = historyUrl
    ? await readPublicJson(new URL(link(historyUrl)))
    : JSON.parse(readFileSync(path, 'utf8'))
  assert(Array.isArray(entries))
  const catalog = await readPublicJson(url)
  if (mode === 'verify') {
    const date = verify(url.origin, catalog, entries)
    if (historyUrl && process.env.GITHUB_ACTIONS === 'true' && process.env.COLLECTOR_ADAPTER) {
      assert.deepEqual(
        entries,
        JSON.parse(readFileSync(path, 'utf8')),
        'Published history differs from checkout'
      )
    }
    console.log('Live declarations match the observation from', date)
    return
  }
  assert(source, 'Specify a trusted local project module such as ./projects.ts')
  execFileSync('git', ['--literal-pathspecs', 'ls-files', '--error-unmatch', '--', source])
  execFileSync('git', ['diff', '--quiet', 'HEAD', '--', '.', ':(exclude)docs/deployments.json'])
  const config = await import(pathToFileURL(source).href)
  const head = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
  const entry = record(url.origin, catalog, head, config.projects ?? config.definitions)
  if (process.env.GITHUB_ACTIONS === 'true') {
    assert.equal(entry.adapter, process.env.COLLECTOR_ADAPTER)
    assert.equal(entry.state, process.env.STATE)
    assert.equal(entry.source, process.env.SOURCE_URL)
    assert.equal(entry.history, process.env.HISTORY_URL)
    if (process.env.DEPLOYMENT_RUN_URL) assert.equal(entry.run, process.env.DEPLOYMENT_RUN_URL)
  }
  entries.push({ observedAt: new Date().toISOString(), ...entry })
  const temp = new URL('deployments.json.tmp', path)
  writeFileSync(temp, JSON.stringify(entries, null, 2) + '\n', { flag: 'wx' })
  renameSync(temp, path)
  console.log('Review docs/deployments.json before publishing.')
}

if (import.meta.main) await main()
