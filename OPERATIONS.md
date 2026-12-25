# Operating a small public collector

Start on Workers Free if losing some submissions is acceptable. Keep the collector separate from application availability. Each send is optional, times out and has no automatic retry. An exhausted quota can interrupt collection or reports. It must never prevent an app from working.

## Request paths

| Action | Work performed |
| --- | --- |
| GET / | Public catalog from code and declared settings. No storage calls. |
| Invalid request | Reject before storage access. Worker invocations still count. |
| Accepted POST | One fixed parameterized statement increments one counter per declared grouping in D1 or SQLite. No cache invalidation. |
| Scheduled refresh | Read up to 10,001 rows. When periods expire, compact the affected projects and reread. Publish one complete validated snapshot if it fits. |
| Valid report GET | One fixed KV key on Cloudflare or an in-memory string on Node. Filter in memory. No SQL, arbitrary storage keys or on-demand refresh. |

The counter dimensions are fixed by [projects.ts](examples/projects.ts). The server supplies the UTC day and increment. A client cannot supply a count, timestamp, record ID, arbitrary string or database query. The example registry has four CLI build combinations, two check combinations and two editor combinations. Even repeated fake requests can populate at most eight distinct aggregate rows per day in this registry. They can still inflate totals, consume writes or convey information through count patterns. Avoid large combinations of attributes.

## Changing aggregation

Use [projects.ts](examples/projects.ts) to choose each project's daily and monthly windows and each event's groupings. The database column named day holds a UTC date, a YYYY-MM month or the marker older. Keeping its name preserves existing daily rows. The [rollup SQL](core/server/aggregation.ts) merges counts separately for each project, event and grouping. SQLite uses an explicit transaction and [D1 runs the statements in a transactional batch](https://developers.cloudflare.com/d1/worker-api/d1-database/). Running the same refresh again does not add the merged rows twice.

**Compaction is irreversible.** Node runs it on startup and hourly. Workers run it on schedule. PAUSE_WRITES only stops submissions. Before upgrading, review the policy, export the database, and compare totals per project, event and grouping on an isolated copy. Disclose backup retention. If a rollback requires the previous daily format, restore that backup and account for intervening writes. Published copies and backups may retain finer detail.

Shortening a time window coarsens the next snapshot. Increasing it cannot recover earlier detail and can mislabel old periods, so use a new project ID or migrate from a compatible backup. Changing the groupings or meaning of an existing event can invalidate old counters or produce incomplete totals. Define a new event name and retain the original definition. Rebuild clients and publish a new deployment record. The previous cached registry is incompatible until refresh.

For each grouping multiply the number of choices of its keys. An empty grouping contributes one. Add these products across a project's events and multiply by `31 × dailyMonths + monthlyMonths + 1`. The bound assumes successful refreshes and a stable registry. The examples use at most 450 CLI rows and 76 editor rows after compaction. There may be more rows during a missed refresh or migration.

## Free plan sizing

Run from the repo root. Arguments are daily accepted events, report requests reaching KV, other Worker requests (including rejected events), stored aggregate rows and optional D1 rows written per event.

```sh
node scripts/cost.ts
node scripts/cost.ts 10000 1440 2000 526
node scripts/cost.ts 10000 1440 100000 526
node scripts/cost.ts 50000 1000 3000 526 2
```

The example budget assumes a dedicated account, 526 stored counters after compaction, 24 refreshes, one row lookup and one row written per accepted event. It includes scheduled invocations conservatively. Confirm actual D1 row counts using the database's Metrics view. The model omits storage growth, CPU time, other services, migrations and traffic bursts. It is an estimate of demand before quotas take effect.

| Resource | Example per day | Free allowance per day |
| --- | ---: | ---: |
| Worker invocations | 13,464 | 100,000 |
| D1 rows read | 22,624 | 5,000,000 |
| D1 rows written | 10,000 | 100,000 |
| KV key reads | 1,440 | 100,000 |
| KV key writes | 24 | 1,000 |

At this volume the modeled Cloudflare services fit Free at $0. Domain registration and any external infrastructure are separate. Hourly snapshots read up to 12,624 rows/day for normal publication in this example. The estimate excludes extra scans, inserts, updates and deletes on rollover days. Budget separately for the initial compaction of an old deployment. Additional groupings increase writes per event. The calculator defaults to the largest grouping count in the registry. An additional 100,000 invalid requests could still exhaust Worker invocations without touching D1.

Check [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) and [limits](https://developers.cloudflare.com/workers/platform/limits/), [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) and [limits](https://developers.cloudflare.com/d1/platform/limits/), and [KV pricing](https://developers.cloudflare.com/kv/platform/pricing/) and [limits](https://developers.cloudflare.com/kv/platform/limits/) before rollout. Workers Paid starts at $5/month and can incur usage charges. The limiter does not impose a billing ceiling.

## Deploy and check

1. Follow the [deployment instructions](README.md#deploy-a-collector). Use a dedicated hostname, D1 database, KV namespace and distinct rate limit namespace IDs per deployment. Never share the snapshot namespace between staging and production. Keep the default public development URLs disabled.
2. On upgrades, retain the existing D1 database and add the SNAPSHOTS binding, hourly cron and WRITE_LIMITER from [wrangler.example.toml](server/cloudflare/wrangler.example.toml). Update LIMITER to 25/minute for the suggested Free profile. Set `migrations_dir` as shown in the template. The first versioned migration adopts the existing counts table. See the [upgrade procedure](deploy/README.md#upgrades). Test with disposable local data first.
3. For the first public deployment, set PAUSE_WRITES=true. Check GET /, review the public deployment details and wait for a successful scheduled run. Verify GET /v1 has a recent asOf. On Cloudflare the cron runs at the top of each UTC hour. [KV propagation](https://developers.cloudflare.com/kv/concepts/how-kv-works/) can take a minute or more. HTTP caches may reuse reports for five minutes. Node builds a snapshot at startup and once per hour in each process.
4. Enable writes by redeploying with PAUSE_WRITES=false. Publish the [deployment record](TRUST.md#public-deployment-history). Monitor Worker invocation count, CPU, D1 rows read and written, KV usage, scheduled failures and the public asOf timestamp. Consider a warning at 70% of any quota and investigate snapshots older than two hours. Avoid recording request URLs or headers in monitoring.
5. The 10,000-row cap prevents a partial export. Check the calculated maximum before adding projects, groupings or attribute values. Benchmark earlier with representative data. Free CPU time (10 ms per invocation), D1 size (500 MB per free database) or the KV value limit (25 MiB) can bind first. A local Wrangler run cannot validate hosted CPU limits. Before reaching capacity, plan a reviewed migration or partition historical aggregates into public static archives. Do not silently drop old definitions or counters.

## Abuse and recovery

- **Fabrication.** Any website can submit a valid event. A public browser bundle or CLI exposes any injected credential. Keep deployment credentials only in the release environment. Inject a public commit URL and job URL for provenance. Neither proves an event was genuine. Never use these counts to determine money, access or unique-user claims.
- **Flooding.** The [Worker rate limiter](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) applies approximately per location after an invocation starts. A steady 40 writes per minute in one location is 57,600 writes/day assuming one row per increment. Multiple locations can exceed Free. Consider [edge rate limiting](https://developers.cloudflare.com/waf/rate-limiting-rules/) on the collector hostname, or proxy limits on Node. Disclose any extra processing of addresses. Avoid interactive challenges that break CLIs.
- **Overload.** Drop failed events. Pause writes to preserve database capacity. If requests themselves threaten availability, block the route at the edge. A write pause alone cannot stop Worker invocations. Publish affected dates and any suspected inflated counts.
- **Stale reports.** A failed build leaves an existing snapshot intact. A cold cache or incompatible registry returns 503 without reading the database. Check scheduler status, schema, old event definitions, quotas, the row cap and KV binding. Restore a compatible reviewed registry and wait for the next run. Do not implement a public cache bypass. A Node restart discards memory and rebuilds from SQLite.
