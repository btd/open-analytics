import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { defineProject, init as initWorker } from '@open-analytics/server-cloudflare'
import { init as initNode } from '@open-analytics/server-node'
import { createClient } from '@open-analytics/client-node'
import * as core from '@open-analytics/core'

const project = () => ({
  name: 'Tools',
  repository: 'https://example.org/tools',
  retention: { dailyMonths: 1, monthlyMonths: 0 },
  events: { run: { purpose: 'Count command runs', attributes: {}, groupBy: [[]] } }
})

test('each server owns init and only sees the supplied project definitions', async () => {
  assert.equal('init' in core, false)
  const supplied = { tools: defineProject(project()) }
  const first = initWorker({ projects: supplied })
  const second = initWorker({ projects: { other: project() } })
  supplied.tools.events.run.purpose = 'changed after initialization'
  const catalog = async (app) => (await app.fetch(new Request('https://example.org/'), {})).json()
  const a = await catalog(first)
  assert.deepEqual(Object.keys(a.projects), ['tools'])
  assert.deepEqual(Object.keys((await catalog(second)).projects), ['other'])
  assert.equal(a.projects.tools.run.purpose, 'Count command runs')
  assert.equal(a.projectInfo.tools.name, 'Tools')
  assert.equal(a.maxRetainedRows, 32)
})

test('configuration fails before startup with the invalid field path', () => {
  for (const init of [initNode, initWorker]) {
    assert.throws(() => init({ projects: {} }), /at least one project/)
    for (const [change, path] of [
      [
        (p) => {
          p.events.run.groupBy = [['private']]
        },
        'events.run.groupBy[0]'
      ],
      [
        (p) => {
          p.events.run.groupBy = []
        },
        'events.run.groupBy'
      ],
      [
        (p) => {
          p.events.run.purpose = ' '
        },
        'events.run.purpose'
      ],
      [
        (p) => {
          p.events.run.attributes = { result: ['ok', 'ok'] }
        },
        'events.run.attributes.result'
      ],
      [
        (p) => {
          p.retention.dailyMonths = -1
        },
        'retention.dailyMonths'
      ],
      [
        (p) => {
          p.secret = 'private'
        },
        'secret'
      ],
      [
        (p) => {
          p.repository = 'http://example.org'
        },
        'repository'
      ]
    ]) {
      const tools = project()
      change(tools)
      assert.throws(
        () => init({ projects: { tools } }),
        (error) => error.message.includes('projects.tools.' + path)
      )
    }
    const tools = project()
    tools.retention.dailyMonths = 1000
    assert.throws(() => init({ projects: { tools } }), /snapshot limit/)
  }
})

test('a Node consumer can submit a totals-only event using just the public entry points', async (t) => {
  const projects = { tools: project() }
  const server = initNode({ projects }, { port: 0, filename: ':memory:', settings: { LOCAL_DEMO: 'true' } })
  t.after(() => server.close())
  await once(server, 'listening')
  assert.equal(server.address().address, '127.0.0.1')
  const origin = 'http://127.0.0.1:' + server.address().port
  const client = createClient({ origin, projects })
  const event = { project: 'tools', event: 'run', attributes: {}, optedIn: true }
  assert.equal(await client.count(event), process.env.DO_NOT_TRACK !== '1')
  assert.ok(server.refreshSnapshot())
  const report = await (await fetch(origin + '/v1')).json()
  assert.equal(report.total, process.env.DO_NOT_TRACK === '1' ? 0 : 1)
})

test('Node init validates network options and closes on a failed bind', async (t) => {
  const config = { projects: { tools: project() } }
  for (const init of [initNode, initWorker]) assert.throws(() => init({ ...config, port: 0 }), /config.port/)
  const options = { filename: ':memory:' }
  assert.throws(() => initNode(config, { ...options, host: '' }), /host/)
  assert.throws(() => initNode(config, { ...options, port: -1 }), /port/)
  const first = initNode(config, { ...options, port: 0 })
  t.after(() => first.close())
  await once(first, 'listening')
  const second = initNode(config, { ...options, host: '127.0.0.1', port: first.address().port })
  const closed = new Promise((resolve) => second.once('close', resolve))
  const [error] = await once(second, 'error')
  assert.equal(error.code, 'EADDRINUSE')
  await closed
})
