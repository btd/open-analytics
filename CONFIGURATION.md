# Configuring projects

Use one TypeScript entry point in your deployment repository. The server package supplies `init()`. Choose an environment by importing the corresponding package. No backend selector, CLI or mandatory project directory is needed.

## Start with one event

This is a complete Worker entry point. The same projects object works with Node.js. The server requires at least one project and does not include sample data.

```ts
import { init } from '@open-analytics/server-cloudflare'

export default init({
  projects: {
    tools: {
      name: 'Tools',
      repository: 'https://github.com/example/tools',
      retention: { dailyMonths: 1, monthlyMonths: 6 },
      events: {
        run: {
          purpose: 'Count completed command runs.',
          attributes: {},
          groupBy: [[]]
        }
      }
    }
  }
})
```

For Node.js, import `init` from `@open-analytics/server-node`, then call `init({ projects }, { host: '127.0.0.1', port: 8787 })`. The first argument has type `Config` from `@open-analytics/core`. Node-specific settings belong in the optional second argument, typed as `NodeOptions`. Both network options are optional and the example shows their defaults. The returned HTTP server emits `listening` when ready and `error` on a failed bind. Use `server.close()` to stop it and release SQLite. Only Node accepts `filename` for SQLite, `limit` for per-minute buckets and `settings` for the disclosure and pause settings. By default Node reads process.env. Workers read their runtime bindings. See the [deployment settings](README.md#deploy-a-collector).

## Share definitions without shipping the server

For one or several apps, put public data in a separate module. Keep backend imports, secrets, database handles and deployment logic in the collector entry point. Use `as const` to preserve literal event and attribute types. This form needs no runtime imports.

```ts
// projects.ts
export const projects = {
  tools: {
    retention: { dailyMonths: 1, monthlyMonths: 6 },
    events: {
      build: {
        purpose: 'Measure use of build modes across toolchains.',
        attributes: { mode: ['debug', 'release'], target: ['native', 'web'] },
        groupBy: [['mode', 'target']]
      }
    }
  }
} as const
```

```ts
// analytics.ts
import { init } from '@open-analytics/server-cloudflare'
import { projects } from './projects.ts'

export default init({ projects })
```

For separately authored projects, both server packages re-export `defineProject({...})`. It validates one project and preserves its literal types. The standalone `@open-analytics/core` package exports it for use in shared code. Combine projects with `init({ projects: { cli, editor } })`. Each instance gets an independent copy. Use separate storage bindings for independent deployments.

## Rules and diagnostics

| Field | Rule |
| --- | --- |
| Project and event IDs | Lowercase letters, digits and hyphens. These are public URL segments. |
| name and repository | Optional public display name and HTTPS repository link without credentials. |
| retention | Required dailyMonths and monthlyMonths, both nonnegative integers. Zero skips a resolution. |
| events | At least one event. Give each a nonblank purpose. |
| attributes | Required map of attribute names to nonempty sets of distinct, nonblank string values. No free text. |
| groupBy | One or more distinct lists of declared keys. Every declared attribute must be used. Key order does not distinguish groupings. |

Unknown configuration fields inside projects and events are rejected. `init()` validates synchronously before opening a database or handling traffic. TypeScript catches shape errors. Running the module catches invalid combinations and capacity problems even in plain JavaScript. For example, an undeclared grouping key produces an error like `projects.tools.events.build.groupBy[0]: undeclared attribute platform`.

For a configuration-only check with core installed, call `validateProjects(projects)` and `retainedRowsFor(projects)` from `@open-analytics/core`. No network access or database is needed. The public catalog at GET / also reports `maxRetainedRows`. Deployment checks should compare the project metadata, collection rules and retention policies against reviewed source. TypeScript configuration is executable. Only import code you trust.

## What becomes public

GET / exposes event definitions under `projects`, optional display information under `projectInfo` and time policies under `retention`. Everything sent in one request travels together, even if stored as independent counts. Never send paths, usernames, credentials or sensitive combinations. Use a new event name when changing the meaning or grouping of existing counters. Review [aggregation changes](OPERATIONS.md#changing-aggregation) before updating a live deployment.
