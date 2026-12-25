import { resolveConfig, type Config } from '@open-analytics/core'
import {
  pendingRollups,
  handle,
  buildSnapshot,
  snapshotKey,
  increment,
  snapshotQuery,
  type Settings,
  type Counter
} from '@open-analytics/core/server'
import type { D1Database, KVNamespace, RateLimit, WorkerVersionMetadata } from '@cloudflare/workers-types'

export { defineProject, type Config, type ProjectDefinitions } from '@open-analytics/core'

export type Bindings = Settings & {
  DB: D1Database
  LIMITER: RateLimit
  SNAPSHOTS: KVNamespace
  WRITE_LIMITER: RateLimit
  CF_VERSION_METADATA?: WorkerVersionMetadata
}

// Only accepted writes use D1 during a request. Keys contain no request metadata or user identifiers.
async function allow(env: Bindings, key: string) {
  if (!(await env.LIMITER.limit({ key })).success) return false
  if (key.startsWith('read:')) return true
  return (await env.WRITE_LIMITER.limit({ key: 'all-projects' })).success
}

type Worker = {
  scheduled(controller: unknown, env: Bindings): Promise<void>
  fetch(request: Request, env: Bindings): Promise<Response>
}

export function init(config: Config): Worker {
  const registry = resolveConfig(config)
  return {
    async scheduled(_controller: unknown, env: Bindings) {
      const now = new Date()
      const read = env.DB.prepare(snapshotQuery)
      let { results } = await read.all<Counter>()
      const work = pendingRollups(registry, results, now)
      if (work.length) {
        const statements = work.map(({ sql, args }) => env.DB.prepare(sql).bind(...args))
        await env.DB.batch(statements)
        results = (await read.all<Counter>()).results
      }
      await env.SNAPSHOTS.put(snapshotKey, buildSnapshot(registry, results, now))
    },

    fetch(request: Request, env: Bindings) {
      return handle(
        registry,
        request,
        {
          async add(...args) {
            await env.DB.prepare(increment)
              .bind(...args)
              .run()
          },
          snapshot: () => env.SNAPSHOTS.get(snapshotKey)
        },
        (key) => allow(env, key),
        env,
        {
          adapter: 'cloudflare',
          versionId: env.CF_VERSION_METADATA?.id
        }
      )
    }
  }
}
