# @open-analytics/server-cloudflare

MIT-licensed collector for Workers, D1 and KV. Save as `analytics.ts`.

```ts
import { init } from '@open-analytics/server-cloudflare'

export default init({
  projects: {
    tools: {
      retention: { dailyMonths: 1, monthlyMonths: 6 },
      events: {
        run: { purpose: 'Count command runs.', attributes: {}, groupBy: [[]] }
      }
    }
  }
})
```

Copy the included wrangler.example.toml to your deployment as wrangler.toml. Configure a dedicated D1 database, KV namespace, rate limit namespaces, public disclosures and hostname. Apply the bundled migrations with `npx wrangler d1 migrations apply DB --remote`. Keep the hourly trigger. GET /v1 returns 503 until the first snapshot. Test with Wrangler locally and run `npx wrangler deploy --dry-run` before deployment.

Never set LOCAL_DEMO on public deployments. Counts include single observations, are publicly downloadable and can be fabricated. Back up before changing retention because scheduled refreshes can irreversibly combine older counters.
