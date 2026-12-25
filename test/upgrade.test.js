import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { resolveConfig } from '@open-analytics/core'
import { migrate } from '../server/node/dist/migrate.js'
import { check } from '../deploy/preflight.ts'
import { config } from '../deploy/projects.ts'

const row = { project: 'tools', event: 'build', day: '2025-01-01', attributes: '{"mode":"debug"}', total: 3 }

test('version one adopts legacy counters and can be reapplied without losing data', (t) => {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  const legacy = readFileSync('core/schema.sql', 'utf8')
  for (const adapter of ['node', 'cloudflare'])
    assert.equal(readFileSync('server/' + adapter + '/migrations/0001_counts.sql', 'utf8'), legacy)
  db.exec(legacy)
  db.prepare('INSERT INTO counts (project, event, day, attributes, total) VALUES (?, ?, ?, ?, ?)').run(
    ...Object.values(row)
  )
  migrate(db)
  migrate(db)
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, 1)
  assert.equal(db.prepare('SELECT total FROM counts').get().total, 3)
  db.exec('PRAGMA user_version = 2')
  assert.throws(() => migrate(db), /Unsupported SQLite/)
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, 2)
})

test('incompatible legacy tables roll back version adoption', (t) => {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  db.exec('CREATE TABLE counts (id INTEGER)')
  assert.throws(() => migrate(db))
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, 0)
})

test('preflight checks historical counters and recorded definitions before migration', () => {
  const previous = resolveConfig(config).catalog
  assert.deepEqual(check(config, [row], previous), { storedRows: 1, maxRetainedRows: 76 })
  assert.throws(() => check(config, [{ ...row, attributes: '{"mode":"old"}' }]), /registry/)
  const next = structuredClone(config)
  const choices = next.projects.tools.events.build.attributes.mode
  choices.push('new')
  assert.equal(check(next, [row], previous).maxRetainedRows, 114)
  choices.shift()
  assert.throws(() => check(next, [], previous), /Removed choices/)
  const changed = structuredClone(config)
  changed.projects.tools.events.build.groupBy.push([])
  assert.throws(() => check(changed, [], previous), /Changed breakdowns/)
  changed.projects.tools.retention.dailyMonths = 0
  assert.throws(() => check(changed, [], previous), /retention migration/)
})
