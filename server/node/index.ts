import { resolveConfig, type Config, type Registry } from '@open-analytics/core'
import {
  pendingRollups,
  handle,
  buildSnapshot,
  increment,
  snapshotQuery,
  type Settings,
  type Store,
  type Counter
} from '@open-analytics/core/server'
import { localLimiter } from './limiter.ts'
import { errorMonitor, type EventEmitter } from 'node:events'
import { createServer } from 'node:http'
import { migrate } from './migrate.ts'
import { DatabaseSync } from 'node:sqlite'

export { defineProject, type Config, type ProjectDefinitions } from '@open-analytics/core'

export function createCollector(
  registry: Registry,
  db: DatabaseSync,
  allow = localLimiter(),
  settings: Settings = {}
) {
  migrate(db)
  const add = db.prepare(increment)
  const read = db.prepare(snapshotQuery)
  let cached: string | null = null
  function refreshSnapshot() {
    try {
      const now = new Date()
      const rows = read.all() as Counter[]
      const work = pendingRollups(registry, rows, now)
      if (!work.length) {
        cached = buildSnapshot(registry, rows, now)
        return true
      }
      db.exec('BEGIN IMMEDIATE')
      try {
        for (const { sql, args } of work) db.prepare(sql).run(...args)
        const next = buildSnapshot(registry, read.all() as Counter[], now)
        db.exec('COMMIT')
        cached = next
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
      return true
    } catch {
      console.error('Snapshot refresh failed. Check the registry, row limit and database.')
      return false
    }
  }
  refreshSnapshot()
  const timer = setInterval(refreshSnapshot, 3_600_000)
  timer.unref()
  const store: Store = {
    add: (...args) => {
      add.run(...args)
    },
    snapshot: () => cached
  }

  const server = createServer(async (req, res) => {
    if (
      !req.method ||
      !req.url?.startsWith('/') ||
      req.headers['transfer-encoding'] ||
      Number(req.headers['content-length'] ?? 0) !== 0
    ) {
      res.writeHead(400, { Connection: 'close' }).end()
      return
    }
    const headers = new Headers()
    for (const name of ['sec-gpc', 'dnt']) {
      const value = req.headers[name]
      if (value !== undefined) headers.set(name, String(value))
    }
    const response = await handle(
      registry,
      {
        url: 'http://localhost' + req.url,
        method: req.method,
        body: null,
        headers
      },
      store,
      allow,
      settings,
      { adapter: 'node' }
    )
    res.writeHead(response.status, Object.fromEntries(response.headers))
    res.end(await response.text())
  })
  server.once('close', () => clearInterval(timer))
  return Object.assign(server, { refreshSnapshot })
}

export type NodeOptions = {
  host?: string
  port?: number
  filename?: string
  settings?: Settings
  limit?: number
}

export function init(config: Config, options: NodeOptions = {}) {
  const registry = resolveConfig(config)
  const host = options.host ?? '127.0.0.1'
  const port = options.port ?? 8787
  if (typeof host !== 'string' || !host.trim()) throw new TypeError('host must be a nonempty string')
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new RangeError('port must be an integer from 0 to 65535')
  }
  const db = new DatabaseSync(options.filename ?? process.env.DB_PATH ?? 'analytics.sqlite')
  let server
  try {
    server = createCollector(registry, db, localLimiter(options.limit), options.settings ?? process.env)
  } catch (error) {
    db.close()
    throw error
  }
  server.once('close', () => db.close())
  // Release the database and timer on a failed bind without swallowing the startup error.
  const failed = () => server.close()
  const events: EventEmitter = server
  events.once(errorMonitor, failed)
  server.once('listening', () => events.off(errorMonitor, failed))
  try {
    server.listen(port, host)
  } catch (error) {
    server.close()
    throw error
  }
  return server
}
