import { resolveProjects } from '@open-analytics/core'
import { definitions } from '../examples/projects.ts'
import { rollup, boundaries, groups, matchingGroup, bucket } from '../core/server/aggregation.ts'
import { createCollector } from '@open-analytics/server-node'
import { retainedRows } from '../scripts/cost.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { increment, snapshotQuery } from '../core/server/store.ts'

const registry = resolveProjects(definitions)

function counters(t) {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  db.exec(readFileSync(new URL('../core/schema.sql', import.meta.url), 'utf8'))
  return db
}

test('repeated events increment one stored aggregate', (t) => {
  const db = counters(t)
  const add = db.prepare(increment)
  for (let i = 0; i < 1000; i++) {
    add.run('example-cli', 'check', '2026-03-01', '[{"fix":"on"}]')
  }
  const rows = db.prepare(snapshotQuery).all()
  assert.equal(rows.length, 1)
  assert.equal(rows[0].total, 1000)
})

test('UTC rollup preserves counts across leap days, year boundaries and retries', (t) => {
  const db = counters(t)
  const add = db.prepare(increment)
  const now = new Date('2025-03-01T00:00:00Z')
  assert.deepEqual(boundaries(now, { dailyMonths: 2, monthlyMonths: 12 }), {
    daily: '2025-02',
    monthly: '2024-02'
  })
  for (const date of [
    '2023-01-30',
    '2024-01-31',
    '2024-02-01',
    '2024-02-29',
    '2025-01-31',
    '2025-02-01',
    '2025-03-01'
  ]) {
    add.run('example-cli', 'check', date, '[{"fix":"on"}]')
  }
  const compact = () => {
    for (const { sql, args } of rollup(registry, now, 'example-cli')) db.prepare(sql).run(...args)
  }
  compact()
  compact()
  const counts = () =>
    Object.fromEntries(
      db
        .prepare(snapshotQuery)
        .all()
        .map((row) => [row.day, row.total])
    )
  assert.deepEqual(counts(), { older: 2, '2024-02': 2, '2025-01': 1, '2025-02-01': 1, '2025-03-01': 1 })
  now.setUTCMonth(3)
  compact()
  assert.deepEqual(counts(), { older: 4, '2025-01': 1, '2025-02': 1, '2025-03-01': 1 })
})

test('Node startup compacts old counters without merging filters or projects', (t) => {
  const db = counters(t)
  const add = db.prepare(increment)
  for (const date of ['2000-01-01', '2000-01-02']) {
    add.run('example-cli', 'build', date, '[{"mode":"debug","target":"web"}]')
    add.run('example-cli', 'build', date, '[{"mode":"release","target":"web"}]')
    add.run('example-editor', 'build', date, '[{"trigger":"manual"}]')
  }
  const server = createCollector(registry, db)
  t.after(() => server.close())
  assert.ok(server.refreshSnapshot())
  const rows = db.prepare(snapshotQuery).all()
  assert.equal(rows.length, 3)
  assert.ok(rows.every((row) => row.day === 'older' && row.total === 2))
  assert.equal(retainedRows, 526)
})

test('each project chooses its own time resolution', () => {
  const now = new Date('2026-03-01T00:00:00Z')
  assert.equal(bucket(now, { dailyMonths: 0, monthlyMonths: 12 }), '2026-03')
  assert.equal(bucket(now, { dailyMonths: 0, monthlyMonths: 0 }), 'older')
  assert.equal(bucket(now, { dailyMonths: 1, monthlyMonths: 0 }), '2026-03-01')
})

test('separate attribute breakdowns never store the pair or double-count totals', async (t) => {
  const { validateDefinition } = await import('../core/validate.ts')
  const { buildSnapshot, reportFromSnapshot } = await import('../core/server/report.ts')
  const { handle } = await import('../core/server/service.ts')
  const config = structuredClone(definitions)
  const schema = config['example-cli'].events.build
  schema.groupBy = [['mode'], ['target']]
  const registry = resolveProjects(config)
  validateDefinition(schema)
  assert.throws(() => validateDefinition({ ...schema, groupBy: [['mode'], ['mode']] }))
  assert.throws(() => validateDefinition({ ...schema, groupBy: [['other']] }))
  assert.equal(matchingGroup(schema, ['mode', 'target']), -1)
  assert.deepEqual(groups(schema, { mode: 'debug', target: 'web' }), [{ mode: 'debug' }, { target: 'web' }])
  const db = counters(t)
  const add = db.prepare(increment)
  const store = {
    add: (...args) => add.run(...args),
    snapshot: () => buildSnapshot(registry, db.prepare(snapshotQuery).all())
  }
  const send = (method, query) =>
    handle(
      registry,
      new Request('https://example.org/v1/example-cli/build' + query, { method }),
      store,
      () => true,
      { LOCAL_DEMO: 'true' },
      { adapter: 'node' }
    )
  for (const mode of ['debug', 'release']) {
    assert.equal((await send('POST', '?target=web&mode=' + mode)).status, 204)
  }
  const rows = db.prepare(snapshotQuery).all()
  assert.equal(rows.length, 3)
  assert.ok(rows.every((row) => Object.keys(JSON.parse(row.attributes)).length === 1))
  const all = reportFromSnapshot(registry, store.snapshot())
  assert.equal(all.total, 2)
  assert.equal(all.breakdowns.length, 1)
  assert.equal((await (await send('GET', '?target=web')).json()).total, 2)
  assert.equal((await (await send('GET', '?mode=debug')).json()).total, 1)
  assert.equal((await send('GET', '?target=web&mode=debug')).status, 400)
})
