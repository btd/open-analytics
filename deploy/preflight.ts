import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { resolveConfig, type Config, type Registry } from '@open-analytics/core'
import { buildSnapshot, snapshotQuery, type Counter } from '@open-analytics/core/server'
import { readPublicJson, timestamp, verify } from './deployment.ts'
import { config } from './projects.ts'

type Catalog = Registry['catalog']

export function check(input: Config, rows: Counter[], previous?: Catalog) {
  const registry = resolveConfig(input)
  if (previous) {
    for (const [id, events] of Object.entries(previous.projects)) {
      assert(registry.isProject(id), 'Removed project ' + id)
      assert.deepEqual(
        registry.catalog.retention[id],
        previous.retention[id],
        'Review retention migration for ' + id
      )
      for (const [name, old] of Object.entries(events)) {
        const event = registry.definition(id, name)
        const path = id + '.' + name
        assert(event, 'Removed event ' + path)
        assert.deepEqual(event.groupBy, old.groupBy, 'Changed breakdowns for ' + path)
        for (const [key, choices] of Object.entries(old.attributes)) {
          assert(
            choices.every((value) => event.attributes[key]?.includes(value)),
            'Removed choices for ' + path + '.' + key
          )
        }
      }
    }
  }
  // Exercise the same bounded validation that publishes reports, without writing or rolling up.
  buildSnapshot(registry, rows)
  return { storedRows: rows.length, maxRetainedRows: registry.retainedRows }
}

function d1(query: string, location: '--local' | '--remote') {
  const output = execFileSync(
    'node_modules/.bin/wrangler',
    ['d1', 'execute', 'DB', location, '--json', '--command', query],
    { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 }
  )
  const [result] = JSON.parse(output)
  assert(result?.success && Array.isArray(result.results), 'D1 query failed')
  return result.results
}

const exists = "SELECT 1 FROM sqlite_schema WHERE type='table' AND name='counts'"

function readRows(target: string): Counter[] {
  if (target === '--local' || target === '--remote')
    return d1(exists, target).length ? d1(snapshotQuery, target) : []
  if (target === '--new') return []
  const db = new DatabaseSync(target, { readOnly: true })
  try {
    return db.prepare(exists).get() ? (db.prepare(snapshotQuery).all() as Counter[]) : []
  } finally {
    db.close()
  }
}

export function checkReport(report: unknown, observedAt: string, now = Date.now()) {
  assert(
    report && typeof report === 'object' && 'asOf' in report && 'counts' in report && 'total' in report,
    'Missing snapshot fields'
  )
  assert(
    Array.isArray(report.counts) && Number.isSafeInteger(report.total) && Number(report.total) >= 0,
    'Invalid snapshot'
  )
  const published = timestamp(report.asOf, 'asOf')
  const age = now - published
  assert(
    age >= 0 && age < 7200000 && published >= timestamp(observedAt, 'observedAt'),
    'Wait for a fresh snapshot after the last deployment'
  )
}

async function main() {
  const [, , target, origin, mode] = process.argv
  assert(
    target && origin && ['paused', 'enabled'].includes(mode),
    'Specify database, origin and paused or enabled'
  )
  const url = new URL(origin)
  assert(url.origin === origin && url.protocol === 'https:', 'Expected a public HTTPS origin')
  const history = JSON.parse(readFileSync('docs/deployments.json', 'utf8'))
  assert(Array.isArray(history))
  const previous = history.findLast((entry) => entry.origin === origin)
  const rows = readRows(target)
  assert(previous || !rows.length, 'Record the current deployment before upgrading existing counters')
  console.log(check(config, rows, previous))
  if (mode === 'enabled') {
    assert(previous, 'Deploy paused and record the deployment first')
    const { catalog } = resolveConfig(config)
    for (const key of ['projects', 'retention', 'projectInfo'] as const)
      assert.deepEqual(previous[key], catalog[key], 'Deploy changed definitions paused first')
    const live = await readPublicJson(url)
    verify(origin, live, history)
    checkReport(await readPublicJson(new URL('/v1', url)), previous.observedAt)
  }
}

if (import.meta.main) await main()
