import { bucket, groups, matchingGroup } from './aggregation.ts'
import { disclosure, type Settings } from './disclosure.ts'
import type { Allow } from './protection.ts'
import type { Store } from './store.ts'
import { reportFromSnapshot } from './report.ts'
import { validAttributes, type Registry } from '../index.ts'

const headers = { 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' }
const status = (code: number) => new Response(null, { status: code, headers })
const json = (value: unknown) => Response.json(value, { headers })

const limited = () =>
  new Response(null, {
    status: 429,
    headers: { ...headers, 'Retry-After': '60' }
  })

async function report(
  registry: Registry,
  store: Store,
  allow: Allow,
  url: URL,
  project?: string,
  event?: string
) {
  const params = url.searchParams
  const attributes = Object.fromEntries(params)
  if (project && event) {
    const schema = registry.definition(project, event)
    if (!schema) return status(404)
    if (
      params.size !== Object.keys(attributes).length ||
      !validAttributes(schema, attributes, true) ||
      matchingGroup(schema, Object.keys(attributes)) < 0
    )
      return status(400)
  } else if (params.size) return status(400)
  if (!(await allow('read:' + (project ?? '*')))) return limited()
  const raw = await store.snapshot()
  if (!raw) return status(503)
  return Response.json(reportFromSnapshot(registry, raw, project, event, attributes), {
    headers: { ...headers, 'Cache-Control': 'public, max-age=300' }
  })
}

type Runtime = { adapter: 'node' } | { adapter: 'cloudflare'; versionId?: string }

export async function handle(
  registry: Registry,
  request: Pick<Request, 'method' | 'url' | 'body' | 'headers'>,
  store: Store,
  allow: Allow,
  settings: Settings,
  runtime: Runtime
) {
  try {
    if (request.method === 'POST') {
      for (const name of ['Sec-GPC', 'DNT']) {
        if (
          request.headers
            .get(name)
            ?.split(',')
            .some((value) => value.trim() === '1')
        )
          return status(403)
      }
    }
    if (request.url.length > 2048) return status(414)
    const url = new URL(request.url)
    if (request.body) {
      // Workers can expose an empty POST as a stream. Reject the first nonempty chunk.
      const reader = request.body.getReader()
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        if (value.byteLength) {
          await reader.cancel()
          return status(400)
        }
      }
    }
    const get = request.method === 'GET'
    if (get && url.pathname === '/' && !url.search) {
      return json({
        deployment: { ...disclosure(settings), ...runtime },
        privacy: 'GPC or DNT overrides opt-in. No client identifiers. Public results include single events.',
        integrity: 'Unauthenticated counts. Events can be forged, repeated, blocked or rate limited.',
        ...registry.catalog,
        maxRetainedRows: registry.retainedRows,
        send: 'POST /v1/{project}/{event} with all listed attributes as query parameters and no body after opt-in',
        export:
          'GET /v1 or /v1/{project}/{event} with optional filters. Hourly snapshots include the UTC generation time in asOf.',
        storage:
          'UTC counters per attribute combination. Each row has a day, month or exclusive before date.',
        metadata: 'Network providers and operators can observe IP addresses, URLs, headers and timing.'
      })
    }
    if (get && url.pathname === '/v1') return await report(registry, store, allow, url)
    const match = /^\/v1\/([a-z0-9-]+)(?:\/([a-z0-9-]+))?$/.exec(url.pathname)
    if (!match) return status(404)
    const [, project, event] = match
    if (!registry.isProject(project)) return status(404)
    if (get) return await report(registry, store, allow, url, project, event)
    if (!event || request.method !== 'POST') return status(405)
    const schema = registry.definition(project, event)
    if (!schema) return status(404)
    const params = url.searchParams
    params.sort()
    const attributes = Object.fromEntries(params)
    if (params.size !== Object.keys(attributes).length || !validAttributes(schema, attributes)) {
      return status(400)
    }
    const { state } = disclosure(settings)
    if (state !== 'enabled' && state !== 'local-demo') return status(503)
    if (!(await allow('write:' + project))) return limited()
    await store.add(
      project,
      event,
      bucket(new Date(), registry.catalog.retention[project]),
      JSON.stringify(groups(schema, attributes))
    )
    return status(204)
  } catch {
    return status(503)
  }
}
