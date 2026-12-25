import { resolveProjects } from '@open-analytics/core'
import { definitions } from '../examples/projects.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import worker from '../examples/worker.ts'
import { maxRows } from '../core/server/store.ts'
import { buildSnapshot, snapshotKey } from '../core/server/report.ts'

const registry = resolveProjects(definitions)

const row = {
  project: 'example-cli',
  event: 'check',
  day: new Date().toISOString().slice(0, 10),
  attributes: '{"fix":"on"}',
  total: 3
}
const get = (env, path) => worker.fetch(new Request('https://example.org' + path), env)

test('reports only use a single fixed cache key, never D1 or a client-supplied key', async () => {
  let reads = 0
  let snapshot = null
  let rows = [row]
  const keys = []
  const env = {
    LIMITER: { limit: async () => ({ success: true }) },
    DB: {
      prepare() {
        reads++
        return { all: async () => ({ results: rows }) }
      }
    },
    SNAPSHOTS: {
      get(key) {
        keys.push(key)
        return snapshot
      },
      put(key, value) {
        assert.equal(key, snapshotKey)
        snapshot = value
      }
    }
  }
  assert.equal((await get(env, '/v1')).status, 503)
  assert.equal(reads, 0)
  await worker.scheduled({}, env)
  for (const [path, total] of [
    ['/v1', 3],
    ['/v1/example-cli', 3],
    ['/v1/example-editor', 0],
    ['/v1/example-cli/check?fix=off', 0],
    ['/v1/example-cli/check?fix=on', 3]
  ]) {
    const res = await get(env, path)
    assert.equal(res.headers.get('cache-control'), 'public, max-age=300')
    assert.equal((await res.json()).total, total)
  }
  assert.equal(reads, 1)
  assert.equal((await get(env, '/v1?refresh=true')).status, 400)
  assert.equal((await get(env, '/v1/example-cli/check?fix=user-value')).status, 400)
  assert.deepEqual(keys, Array(6).fill(snapshotKey))
  const original = snapshot
  rows = [{ ...row, attributes: '{"private":"sensitive"}' }]
  await assert.rejects(worker.scheduled({}, env))
  assert.equal(snapshot, original)
  snapshot = JSON.stringify({ ...JSON.parse(snapshot), registry: 'outdated' })
  assert.equal((await get(env, '/v1')).status, 503)
  assert.equal(reads, 2)
})

test('the snapshot limit accepts a full report and rejects overflow without truncation', () => {
  const rows = Array(maxRows).fill(row)
  assert.equal(JSON.parse(buildSnapshot(registry, rows)).counts.length, maxRows)
  rows.push(row)
  assert.throws(() => buildSnapshot(registry, rows), /exceeds configured row limit/)
})

test('cross-project write budget stops D1 access', async () => {
  const request = new Request('https://example.org/v1/example-cli/check?fix=on', { method: 'POST' })
  const res = await worker.fetch(request, {
    LOCAL_DEMO: 'true',
    LIMITER: { limit: async () => ({ success: true }) },
    WRITE_LIMITER: { limit: async ({ key }) => ({ success: key !== 'all-projects' }) }
  })
  assert.equal(res.status, 429)
  assert.equal(res.headers.get('retry-after'), '60')
})

test('cost model separates report traffic, scheduled scans and ingestion', async () => {
  const { estimate } = await import('../scripts/cost.ts')
  const normal = estimate(10_000, 1440, 2000, 2920)
  assert.equal(normal.usage.d1RowsRead[0], 80_080)
  assert.equal(normal.usage.workerInvocations[0], 13_464)
  assert.equal(normal.withinDailyQuotas, true)
  const flood = estimate(10_000, 100_000, 2000, 2920)
  assert.equal(flood.withinDailyQuotas, false)
  assert.deepEqual(normal.usage.d1RowsRead, flood.usage.d1RowsRead)
  assert.equal(estimate(60_000, 0, 0, 1, 2).withinDailyQuotas, false)
})
