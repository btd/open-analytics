import { resolveProjects } from '@open-analytics/core'
import { definitions } from '../examples/projects.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { DatabaseSync } from 'node:sqlite'
import { createCollector } from '@open-analytics/server-node'
import { createClient } from '@open-analytics/client-node'
import worker from '../examples/worker.ts'

const registry = resolveProjects(definitions)

async function count({ origin, ...event }) {
  return createClient({ origin, projects: definitions }).count(event)
}

// Keep test-only submissions independent of the developer's shell preference.
test.beforeEach((t) => {
  const prior = process.env.DO_NOT_TRACK
  delete process.env.DO_NOT_TRACK
  t.after(() => {
    if (prior === undefined) delete process.env.DO_NOT_TRACK
    else process.env.DO_NOT_TRACK = prior
  })
})

const example = {
  attributes: { mode: 'debug', target: 'web' },
  project: 'example-cli',
  event: 'build',
  origin: 'https://example.org'
}

test('no network without affirmative consent, no arbitrary parameters or remote HTTP', async (t) => {
  const send = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 204 }))
  for (const optedIn of [undefined, false, 1, 'true']) {
    assert.equal(await count({ ...example, optedIn }), false)
  }
  for (const invalid of [
    { attributes: { mode: 'secret', target: 'web' } },
    { event: 'private-name' },
    { event: 'build?name=x' }
  ]) {
    assert.equal(await count({ ...example, optedIn: true, ...invalid }), false)
  }
  process.env.DO_NOT_TRACK = '1'
  assert.equal(await count({ ...example, optedIn: true }), false)
  delete process.env.DO_NOT_TRACK
  await assert.rejects(count({ ...example, origin: 'http://example.org', optedIn: true }), /origin/)
  assert.equal(send.mock.callCount(), 0)
  assert.equal(await count({ ...example, optedIn: true }), true)
  const [url, options] = send.mock.calls[0].arguments
  assert.equal(url, 'https://example.org/v1/example-cli/build?mode=debug&target=web')
  assert.deepEqual(options, {
    method: 'POST',
    redirect: 'error',
    signal: options.signal
  })
  send.mock.mockImplementation(async () => {
    throw Error('offline')
  })
  assert.equal(await count({ ...example, optedIn: true }), false)
  assert.equal(send.mock.callCount(), 2)
})

test('client to SQLite, public export and project isolation', async (t) => {
  const db = new DatabaseSync(':memory:')
  const server = createCollector(registry, db, undefined, { LOCAL_DEMO: 'true' }).listen(0, '127.0.0.1')
  t.after(() => {
    server.close()
    db.close()
  })
  await once(server, 'listening')
  const origin = 'http://127.0.0.1:' + server.address().port
  const get = async (path) => (await fetch(origin + path)).json()
  assert.ok((await get('/')).projects['example-cli'].build)
  for (const [path, body, code] of [
    ['/example-cli/build?mode=debug&target=web', 'secret', 400],
    ['/example-cli/build?mode=debug&target=web&mode=release', undefined, 400],
    ['/example-cli/build?mode=debug', undefined, 400],
    ['/example-cli/build?mode=debug&target=secret', undefined, 400],
    ['/example-cli/build?uid=x', undefined, 400],
    ['/example-editor/check', undefined, 404],
    ['/constructor/build', undefined, 404],
    ['/example-cli/unknown', undefined, 404]
  ]) {
    assert.equal((await fetch(origin + '/v1' + path, { method: 'POST', body })).status, code)
  }
  const initial = await get('/v1')
  assert.deepEqual(initial.counts, [])
  assert.equal(initial.total, 0)
  const send = (project, attributes = example.attributes) =>
    count({ ...example, origin, project, attributes, optedIn: true })
  assert.ok(
    (
      await Promise.all([
        send('example-cli'),
        send('example-cli', { target: 'web', mode: 'debug' }),
        send('example-editor', { trigger: 'manual' })
      ])
    ).every(Boolean)
  )
  assert.deepEqual(await get('/v1'), initial)
  assert.ok(server.refreshSnapshot())
  const { counts } = await get('/v1')
  assert.deepEqual(
    counts,
    db
      .prepare('SELECT * FROM counts ORDER BY project, day, event')
      .all()
      .map((row) => ({ ...row, attributes: JSON.parse(row.attributes) }))
  )
  assert.equal(
    counts.filter((row) => row.project === 'example-cli').reduce((n, row) => n + row.total, 0),
    2
  )
  assert.equal(counts.at(-1).total, 1)
  assert.ok(await send('example-cli', { mode: 'release', target: 'web' }))
  server.refreshSnapshot()
  const path = '/v1/example-cli/build'
  assert.equal((await get(path + '?target=web')).total, 3)
  assert.equal((await get(path + '?mode=debug&target=web')).total, 2)
  assert.equal((await get(path + '?mode=release&target=native')).total, 0)
  assert.equal((await fetch(origin + path + '?unknown=x')).status, 400)
  assert.deepEqual((await get('/v1/example-editor')).counts, [counts.at(-1)])
})

test('worker rejects bodies and fails closed on storage error', async () => {
  const url = 'https://example.org/v1/example-cli/build?mode=debug&target=web'
  const limiter = { limit: async () => ({ success: true }) }
  const post = (body) =>
    worker.fetch(new Request(url, { method: 'POST', body }), {
      LOCAL_DEMO: 'true',
      LIMITER: limiter,
      WRITE_LIMITER: limiter
    })
  assert.equal((await post('secret')).status, 400)
  assert.equal((await post('')).status, 503)
  assert.equal((await post()).status, 503)
})

test('browser writes share the project budget across sites', async (t) => {
  const { localLimiter } = await import('../server/node/limiter.ts')
  let now = 0
  const db = new DatabaseSync(':memory:')
  const server = createCollector(
    registry,
    db,
    localLimiter(1, () => now),
    { LOCAL_DEMO: 'true' }
  ).listen(0, '127.0.0.1')
  t.after(() => {
    server.close()
    db.close()
  })
  await once(server, 'listening')
  const base = 'http://127.0.0.1:' + server.address().port
  const url = base + '/v1/example-editor/build?trigger=manual'
  const post = (headers) => fetch(url, { method: 'POST', headers })
  assert.equal((await post({ origin: 'https://any.example.org' })).status, 204)
  assert.equal((await post({ origin: 'https://another.example.org' })).status, 429)
  assert.equal((await fetch(base + '/v1/example-cli/check?fix=on', { method: 'POST' })).status, 204)
  server.refreshSnapshot()
  assert.equal((await (await fetch(url)).json()).total, 1)
  assert.equal((await fetch(url)).status, 429)
  now += 60_000
  assert.equal((await post({ origin: 'null' })).status, 204)
  server.refreshSnapshot()
  assert.equal((await (await fetch(url)).json()).total, 2)
})

test('Worker denies over-budget requests before accessing D1', async () => {
  const request = new Request('https://example.org/v1/example-cli/check?fix=off', { method: 'POST' })
  const keys = []
  const response = await worker.fetch(request, {
    LOCAL_DEMO: 'true',
    LIMITER: {
      limit: async ({ key }) => {
        keys.push(key)
        return { success: false }
      }
    }
  })
  assert.equal(response.status, 429)
  assert.deepEqual(keys, ['write:example-cli'])
})

test('privacy headers block writes, disclosures are public and pausing preserves reads', async (t) => {
  const settings = { SECRET: 'never expose this' }
  const db = new DatabaseSync(':memory:')
  const server = createCollector(registry, db, undefined, settings).listen(0, '127.0.0.1')
  t.after(() => {
    server.close()
    db.close()
  })
  await once(server, 'listening')
  const base = 'http://127.0.0.1:' + server.address().port
  const post = (headers) => fetch(base + '/v1/example-cli/check?fix=on', { method: 'POST', headers })
  const catalog = async () => (await (await fetch(base)).json()).deployment
  assert.equal((await post()).status, 503)
  assert.equal((await catalog()).state, 'missing-disclosure')
  Object.assign(settings, {
    OPERATOR: 'Example',
    CONTACT: 'example@example.org',
    SOURCE_URL: 'https://example.org/rev/abc',
    HOSTING: 'local',
    LOG_RETENTION: 'none',
    BACKUP_RETENTION: 'none'
  })
  const source = settings.SOURCE_URL
  settings.SOURCE_URL = 'https://['
  assert.equal((await catalog()).state, 'missing-disclosure')
  assert.equal((await post()).status, 503)
  settings.SOURCE_URL = source
  assert.equal((await catalog()).state, 'enabled')
  assert.equal((await catalog()).source, settings.SOURCE_URL)
  assert.ok(!(await (await fetch(base)).text()).includes(settings.SECRET))
  for (const headers of [{ 'Sec-GPC': '1' }, { DNT: '1' }]) {
    assert.equal((await post(headers)).status, 403)
  }
  assert.equal((await post()).status, 204)
  server.refreshSnapshot()
  settings.PAUSE_WRITES = 'true'
  assert.equal((await post()).status, 503)
  assert.equal((await catalog()).state, 'paused')
  assert.equal((await (await fetch(base + '/v1', { headers: { DNT: '1' } })).json()).total, 1)
})

test('browser build stays silent when imported during server-side rendering', async (t) => {
  const browser = await import('@open-analytics/client-browser')
  const send = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 204 }))
  assert.equal(
    await browser
      .createClient({ origin: example.origin, projects: definitions })
      .count({ ...example, optedIn: true }),
    false
  )
  await assert.rejects(count({ ...example, origin: 'http://example.org', optedIn: true }), /origin/)
  assert.equal(send.mock.callCount(), 0)
})

test('the public catalog reflects every project definition', async () => {
  const response = await worker.fetch(new Request('https://example.org/'), { SECRET: 'private' })
  const live = await response.json()
  assert.deepEqual(live.deployment, { adapter: 'cloudflare', state: 'missing-disclosure' })
  for (const field of ['projects', 'retention']) {
    assert.deepEqual(Object.keys(live[field]), Object.keys(definitions))
  }
  for (const [id, project] of Object.entries(definitions)) {
    assert.deepEqual(live.projects[id], project.events)
    assert.deepEqual(live.retention[id], project.retention)
  }
})
