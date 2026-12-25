# @open-analytics/server-node

Self-hosted Node.js 24.14+ and SQLite collector. MIT licensed. Save as `analytics.ts` in an ES module project.

```ts
import { init } from '@open-analytics/server-node'

init({
  projects: {
    tools: {
      retention: { dailyMonths: 1, monthlyMonths: 6 },
      events: {
        run: { purpose: 'Count command runs.', attributes: {}, groupBy: [[]] }
      }
    }
  }
}, { host: '127.0.0.1', port: 8787, filename: 'analytics.sqlite' })
```

The first argument is the shared `Config` from core. All Node options go in the optional second argument. Calling `init` starts the server. Host and port default to `127.0.0.1` and `8787`. Keep the returned server if you need to handle startup errors or call `server.close()`.

Run `LOCAL_DEMO=true node analytics.ts` for local testing only. Read the catalog at GET /. Send a synthetic empty POST to /v1/tools/run. The public GET /v1 snapshot refreshes hourly and on startup.

For production, fill in deployment.env.example and run `node --env-file=.env analytics.ts` behind a TLS reverse proxy. Remove LOCAL_DEMO. Writes require public operator, contact, source, hosting and retention disclosures. Use PAUSE_WRITES=true to stop submissions. All counts including single observations are public and can be fabricated. Back up before changing retention because startup can irreversibly combine older counters.
