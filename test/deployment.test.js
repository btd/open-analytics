import { definitions } from '../examples/projects.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import worker from '../examples/worker.ts'
import { record, verify } from '../scripts/deployment.ts'

const origin = 'https://analytics.example.org'
const head = 'a'.repeat(40)
const env = {
  OPERATOR: 'Example',
  CONTACT: 'admin@example.org',
  HOSTING: 'Cloudflare',
  BACKUP_RETENTION: '30 days',
  LOG_RETENTION: '1 day',
  SOURCE_URL: 'https://github.com/example/repo/tree/' + head,
  DEPLOYMENT_RUN_URL: 'https://github.com/example/repo/actions/runs/10',
  HISTORY_URL: 'https://example.github.io/repo/deployments.json',
  CF_VERSION_METADATA: { id: 'release-1', tag: 'hidden' },
  SECRET: 'hidden'
}
const catalog = async () => (await worker.fetch(new Request(origin), env)).json()

test('record public deployment details and verify the latest observation per origin', async () => {
  const live = await catalog()
  const entry = record(origin, live, head, definitions)
  assert.equal(entry.versionId, 'release-1')
  assert.equal(entry.history, env.HISTORY_URL)
  assert.equal(entry.run, env.DEPLOYMENT_RUN_URL)
  assert.ok(!JSON.stringify(entry).includes('hidden'))
  const history = [{ ...entry, observedAt: '2020-12-25T00:00:00Z' }]
  live.deployment.state = 'paused'
  assert.throws(() => verify(origin, live, history))
  history.push({ ...record(origin, live, head, definitions), observedAt: '2020-12-25T01:00:00Z' })
  history.push({ ...entry, origin: 'https://other.example.org' })
  assert.equal(verify(origin, live, history), history[1].observedAt)
  live.deployment.versionId = 'release-2'
  assert.throws(() => verify(origin, live, history))
})

test('reject mismatched source, registry, retention and credential-bearing links', async () => {
  const live = await catalog()
  assert.throws(() => record(origin, live, 'b'.repeat(40), definitions))
  assert.throws(() => record(origin, { ...live, projects: {} }, head, definitions))
  assert.throws(() => record(origin, { ...live, retention: {} }, head, definitions))
  assert.throws(
    () => record(origin, live, head, { other: definitions['example-cli'] }),
    /differ from checkout/
  )
  live.deployment.run += '?token=private'
  assert.throws(() => record(origin, live, head, definitions))
})

test('the public catalog reflects every project definition', async () => {
  const live = await catalog()
  for (const field of ['projects', 'retention']) {
    assert.deepEqual(Object.keys(live[field]), Object.keys(definitions))
  }
  for (const [id, project] of Object.entries(definitions)) {
    assert.deepEqual(live.projects[id], project.events)
    assert.deepEqual(live.retention[id], project.retention)
  }
})

test('verification rejects missing, malformed or future observations and changed disclosures', async () => {
  const live = await catalog()
  const entry = record(origin, live, head, definitions)
  assert.throws(() => verify(origin, live, []), /No observation/)
  for (const observedAt of [undefined, 'yesterday', '2020-02-31T12:00:00Z', '9999-12-31T00:00:00Z']) {
    assert.throws(() => verify(origin, live, [{ ...entry, observedAt }]), /observedAt|Future observation/)
  }
  const history = [{ ...entry, observedAt: new Date().toISOString() }]
  for (const field of ['hosting', 'logs', 'backups', 'operator', 'contact', 'history', 'run']) {
    const changed = structuredClone(live)
    changed.deployment[field] += '-changed'
    assert.throws(() => verify(origin, changed, history))
  }
})

test('enabling requires a complete recent report generated since the observation', async () => {
  const { checkReport } = await import('../deploy/preflight.ts')
  const now = Date.parse('2025-01-02T03:00:00Z')
  const observed = '2025-01-02T02:00:00Z'
  const report = { counts: [], total: 0, asOf: '2025-01-02T02:30:00.000Z' }
  checkReport(report, observed, now)
  for (const asOf of ['2025-01-02T01:59:59Z', '2025-01-02T03:01:00Z', null, 'invalid']) {
    assert.throws(() => checkReport({ ...report, asOf }, observed, now))
  }
  assert.throws(() => checkReport(report, observed, now + 5400000), /fresh snapshot/)
  assert.throws(() => checkReport({ asOf: report.asOf }, observed, now), /Missing snapshot/)
})

test('deployment history supports SHA-256 repositories and rejects truncated revisions', async () => {
  const live = await catalog()
  const revision = 'b'.repeat(64)
  live.deployment.source = env.SOURCE_URL.replace(head, revision)
  const entry = record(origin, live, revision, definitions)
  const observedAt = new Date().toISOString()
  assert.equal(verify(origin, live, [{ ...entry, observedAt }]), observedAt)
  live.deployment.source = live.deployment.source.slice(0, -1)
  assert.throws(() => record(origin, live, revision.slice(0, -1), definitions), /full Git commit/)
})
