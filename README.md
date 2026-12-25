# Open Analytics

Self-hosted, opt-in usage counts for open-source apps and CLIs. One deployment serves multiple projects. Anyone can inspect the event definitions and download the latest hourly snapshot of counters. The client, server and configuration are [MIT licensed](LICENSE).

**Only count actions that are safe to publish immediately, even at a count of one.** Read the [trust contract](TRUST.md) before integrating. The examples below use fictional projects.

## Choose a package

| Package | Use |
| --- | --- |
| [@open-analytics/server-cloudflare](server/cloudflare) | `export default init({ projects })` for Workers, D1 and KV |
| [@open-analytics/server-node](server/node) | `init({ projects }, { port: 8787 })` for Node.js and SQLite |
| [@open-analytics/client-browser](clients/browser) | `createClient({ origin, projects })` for a browser window |
| [@open-analytics/client-node](clients/node) | The same client API for a Node.js CLI |
| [@open-analytics/core](core) | Shared types, validation, protocol and storage schema |

Each server package provides its own `init`. Supply your public configuration in your own TypeScript file. This minimal Worker counts a single action.

```ts
// analytics.ts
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

See [project configuration](CONFIGURATION.md) for a shared `projects.ts`, validation and multiple projects. The [Node example](server/node/README.md) shows the equivalent SQLite setup.

## Try the repository demo

Use Node.js 24.14 or newer. The demo uses [fictional projects](examples/projects.ts).

```sh
npm ci
npm test
LOCAL_DEMO=true npm start
```

Demo mode bypasses operator disclosures for local testing only. Never expose it publicly. This starts a loopback server on port 8787 with a local analytics.sqlite file. Override PORT or DB_PATH to change these defaults. For public hosting, put a TLS reverse proxy in front and review its access logs.

Try a synthetic event in another terminal. Reports use the previous snapshot until the next hourly refresh. Restart the local demo after the POST to refresh immediately from the same SQLite file.

```sh
base=http://127.0.0.1:8787
curl "$base/"
curl -i -X POST "$base/v1/example-cli/build?mode=debug&target=web"
curl "$base/v1/example-cli/build?target=web"
curl "$base/v1/example-cli/build?mode=debug&target=web"
curl "$base/v1/example-cli"
curl "$base/v1"
```

## Install in your own project

The package names are provisional and these builds are unpublished. After `npm ci` in this repository, build local npm packages.

```sh
npm run build
mkdir -p dist
npm pack --workspaces --pack-destination dist
```

In a separate ES module project, install the core tarball alongside the package you need. For example, to try the Worker in an empty directory, adjust the path below.

```sh
npm init -y
npm pkg set type=module
packages=/path/to/open-analytics/dist
npm install "$packages/open-analytics-core-0.1.0.tgz" "$packages/open-analytics-server-cloudflare-0.1.0.tgz"
```

Save the Worker example as `analytics.ts` and follow [deployment](#deploy-a-collector). For SQLite use `open-analytics-server-node-0.1.0.tgz` instead of the Worker tarball. For an app, install core with `open-analytics-client-browser-0.1.0.tgz` or `open-analytics-client-node-0.1.0.tgz`. Each package includes ES modules and TypeScript declarations.

## Choose what survives an event

Your [project definition](CONFIGURATION.md) is the source of truth for retention and events. Edit it once, rebuild the clients and redeploy the collector. The public catalog derives its settings from that definition. Each event declares its allowed values and exactly which combinations to count. The public catalog exposes these settings as `retention[project]` and `projects[project][event].groupBy`.

```ts
const example = {
  retention: { dailyMonths: 2, monthlyMonths: 12 },
  events: {
    build: {
      purpose: 'Compare build modes across targets.',
      attributes: { mode: ['debug', 'release'], target: ['native', 'web'] },
      groupBy: [['mode', 'target']]
    }
  }
}
```

- `[['mode', 'target']]` keeps the joint count. Either attribute or both may be filtered.
- `[['mode'], ['target']]` stores two independent counts. The request contains both values, but the database never records the pair. A combined filter returns 400.
- `[[]]` with `attributes: {}` keeps only an event count. Remove attributes you never count.

Time periods are disjoint UTC calendar intervals. With the policy above, the current and previous month retain daily detail. The preceding 12 months retain one row per month. All earlier activity becomes a single older counter for each selected combination. Set dailyMonths to zero to start at monthly resolution, or both values to zero for all-time counters. Each refresh merges expired counters and removes their source rows transactionally.

**Before upgrading an existing deployment**, read the [migration notes](OPERATIONS.md#changing-aggregation). Node startup and the Worker schedule can irreversibly combine historical detail even with writes paused.

## Integrate a project

Share the [public projects module](CONFIGURATION.md#share-definitions-without-shipping-the-server) between the collector and the app. Use a new event name when changing the meaning or required attributes of an existing event. Keep historical definitions available.

The Node client honors DO_NOT_TRACK=1. Keep the collector origin fixed and disclose it. The app owns the consent UI, stores the choice locally and must let users withdraw it. An example for the build event alone follows.

> Share build counts? After each completed build, we send its mode (debug or release) and target (native or web) to analytics.example.org. Hourly public snapshots show daily counts for the current month, monthly counts for the prior six months and one combined earlier total. The host can see your IP address, request time and headers. Sharing is off by default. You can turn it off in Settings at any time.

Link the prompt to your deployment disclosure and show the exact URL. Call the client only for the actions covered by consent.

```ts
import { createClient } from '@open-analytics/client-node'
import { projects } from './projects.ts'

const analytics = createClient({ origin: 'https://analytics.example.org', projects })

export async function afterBuild(shareBuildCounts = false) {
  return analytics.count({
    optedIn: shareBuildCounts,
    project: 'tools',
    event: 'build',
    attributes: { mode: 'debug', target: 'web' }
  })
}
```

The client checks the registry locally. It sends nothing without explicit opt-in. It requests no credentials or referrer, refuses redirects, times out after 1.5 seconds and never retries. A false result should leave normal application behavior unchanged. The runtime can add headers such as User-Agent and Origin. Inspect actual traffic on each supported platform.

## Run in a browser

For the same build event, change the client import to `import { createClient } from '@open-analytics/client-browser'`. Bundle it with your site. The browser client returns false outside a browser window, including during server-side rendering. Read the current consent setting on every action. Use a separate HTTPS origin for the collector and include it in your Content Security Policy's connect-src if needed.

Before every send, the browser checks [Global Privacy Control](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/globalPrivacyControl) and legacy [Do Not Track](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/doNotTrack). We treat either affirmative signal as an opt-out even after app consent. The client sends nothing and returns false. Absence of a signal never grants consent. The collector also rejects POSTs with Sec-GPC: 1 or DNT: 1 before counting. Preserve these headers at your proxy. A header-only signal still reaches the network. Readers can inspect reports regardless of preference.

After building, run `node scripts/browser.js` with Google Chrome installed (or set CHROME to its executable path). It tests two loopback origins with a disposable browser profile and an in-memory collector.

## Protect the collector

- **Fabricated counts.** Any website or CLI can submit a valid event. A key distributed in open client code would also be public. Treat the results as unverified. If a metric needs authenticated provenance, have a trusted project server validate that action and report it via a separate authenticated endpoint. This public collector does not provide that guarantee.
- **Database load.** GET requests never query SQLite or D1. A scheduler publishes one validated snapshot. Only the server chooses the cache key. The Cloudflare template limits writes to 25 per project and 40 across all projects per minute per location. Reads have separate 25/minute buckets for each project and the global export. Node defaults to 120/minute per bucket per process. Excess requests return 429.
- **Hosting costs.** Node limits apply per process. [Cloudflare limits](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) are approximate per location. Neither caps total spend. Requests still reach the service, including invalid requests and catalog reads. Configure request limits at the reverse proxy or edge before public launch, monitor invocation and database usage, set billing alerts and keep a way to disable the public route. Disclose any additional metadata your provider uses.

Run `node scripts/cost.ts` in this repository for a Free plan estimate using [the example definitions](examples/projects.ts). See [operations and cost limits](OPERATIONS.md) for sizing, cache behavior, abuse handling and migration.

## Public API

| Request | Result |
| --- | --- |
| GET / | Event catalog, purposes, allowed attributes and storage rules |
| POST /v1/{project}/{event}?key=value | Empty body, all declared attributes required exactly once. Returns 204 on success |
| GET /v1/{project}/{event}?key=value | Aggregate rows matching all supplied attributes and a combined total |
| GET /v1/{project} | All counters for one project |
| GET /v1 | All counters from the latest published snapshot |

Reports include `asOf`, `counts` and `total`. Each counter has exactly one time field, either `day` (YYYY-MM-DD), `month` (YYYY-MM) or `before` (exclusive UTC date). The first declared grouping supplies the unfiltered counts and total. Additional groupings appear separately in `breakdowns`. Never sum these into the total. Filtered requests use the first grouping containing every requested key. Filters run against the same snapshot in memory. A cache miss or registry mismatch returns 503. There is no public refresh endpoint. Keep historical event definitions in the registry while their counters remain stored.

Filters are exact string matches. Unknown values, duplicate keys and unexpected attributes return 400. The server independently checks the registry. The complete export lets anyone run more complex queries offline. For example, count builds by target with jq.

```sh
curl -fsS "$base/v1/example-cli/build" | jq '.counts | group_by(.attributes.target) | map({target: .[0].attributes.target, total: map(.total) | add})'
```

Each accepted POST increments one [SQLite row](core/schema.sql) per declared grouping, keyed by project, server-selected UTC period, event and the selected attributes. The application stores no individual request records or identifiers. Polling can reveal when a rare action occurred. URLs include all submitted attributes and may be logged outside the application. Avoid sensitive categories and combinations. Withdrawing consent stops future sends. Individual contributions cannot be isolated for deletion.

Anyone can submit valid events. Counts include duplicates and can be inflated. They measure accepted requests, with no way to verify unique users or consent at the server. Review abuse controls and costs before public exposure. The snapshot holds at most 10,000 rows. A failed refresh preserves the previous compatible snapshot. Monitor asOf for staleness.

## Develop locally

Run `npx oxfmt --write` to format code and configuration. Run `npm run check` to verify formatting, lint with Oxlint and type-check the workspaces, examples and scripts. Lint warnings fail the check. Run `npm test` to include integration tests.

Each workspace owns its runtime dependencies and TypeScript configuration. Keep [shared code](core) independent of runtime-specific APIs.

## Trace a deployment

The JSON catalog at GET / can link to the exact source revision, deployment job and [public history](docs/deployments.json). Follow the [recording and verification guide](TRUST.md#public-deployment-history) to publish observations through GitHub Pages or another static host. Verification reads the catalog without sending an analytics event.

## Deploy a collector

Start with the [independent deployment templates](deploy/README.md) for a public operator repository. They include migration instructions, preflight checks and GitHub Actions for recording releases. See [package releases](RELEASING.md) for the separate npm workflow.

Before deploying, review your own projects, publish the reviewed source and read [TRUST.md](TRUST.md). Both adapters expose the following **public** settings at GET /. Never put secrets in them.

| Setting | What to publish |
| --- | --- |
| OPERATOR and CONTACT | Who runs the collector and where to report concerns |
| SOURCE_URL | HTTPS permalink to the exact deployed revision, including links to the client integrations |
| HOSTING | Providers and intermediaries that can see requests |
| LOG_RETENTION | Request metadata logged at each layer and for how long |
| BACKUP_RETENTION | What is backed up and when copies expire |

Optional deployment tracking uses HISTORY_URL and DEPLOYMENT_RUN_URL. Both are public.

Missing required fields or an invalid source URL disable writes with HTTP 503. These are operator declarations. The code cannot verify them. Never set LOCAL_DEMO on public deployments. Set PAUSE_WRITES=true and restart or redeploy to stop counting while preserving the catalog and exports. To stop network traffic reaching the collector, disable its route at the edge.

### Node.js and SQLite

Copy `node_modules/@open-analytics/server-node/deployment.env.example` to `.env`, fill in the fields and set DB_PATH to a persistent writable path. Run the following as an unprivileged user under your service manager from your deployment directory.

```sh
node --env-file=.env analytics.ts
```

Forward HTTPS traffic to 127.0.0.1:8787, preserve privacy headers and disable unnecessary request logs. Set proxy request limits before opening public access. Keep the database outside the web root and test restoring backups.

### Cloudflare Workers, D1 and KV

The [Worker](server/cloudflare/index.ts) and [Node adapter](server/node/index.ts) share the same [request handler](core/server/service.ts), [SQL](core/server/store.ts) and schema. Test with local D1 using these commands.

```sh
cp -n node_modules/@open-analytics/server-cloudflare/wrangler.example.toml wrangler.toml
npx wrangler@4.177.0 d1 migrations apply DB --local
npx wrangler@4.177.0 dev --local --var LOCAL_DEMO:true
```

After posting a synthetic event, simulate the [scheduled trigger](https://developers.cloudflare.com/workers/configuration/cron-triggers/) from another terminal. This endpoint exists in local Wrangler only.

```sh
curl http://127.0.0.1:8787/cdn-cgi/local/scheduled
curl http://127.0.0.1:8787/v1
```

To host on Cloudflare, follow the [D1 setup guide](https://developers.cloudflare.com/d1/get-started/). Authenticate Wrangler, create a database and a dedicated KV namespace. Keep existing wrangler.toml files when upgrading.

```sh
npx wrangler@4.177.0 login
npx wrangler@4.177.0 d1 create open-analytics
npx wrangler@4.177.0 kv namespace create SNAPSHOTS
```

Set database_id and the SNAPSHOTS namespace id from the create outputs, fill in [vars] and uncomment the top-level [custom domain route](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/) with a dedicated hostname in your Cloudflare zone. The template disables workers.dev, preview URLs and Worker observability. Review [logging settings](https://developers.cloudflare.com/workers/observability/logs/workers-logs/) and provider metadata separately. Publish your disclosure before sending real events.

```sh
npx wrangler@4.177.0 deploy --dry-run
npx wrangler@4.177.0 d1 migrations apply DB --remote
npx wrangler@4.177.0 deploy
```

### Verify and operate

Open the public collector root and verify deployment.state is enabled. Review all declarations and confirm GET /v1 returns the expected counters after the first successful scheduled refresh. A new deployment without a snapshot returns 503 for reports until then. Before enabling real clients, use a staging deployment to test synthetic events, privacy preferences and pausing. Production test events permanently affect the public counts. Test the actual app in browser network tools with consent off and on. Check provider dashboards for unexpected metadata and set cost alerts. If abuse occurs, pause writes, publish the affected projects and dates and keep the original exports available.

To move hosts, pause writes, [export D1 as SQL](https://developers.cloudflare.com/d1/best-practices/import-export-data/), load it into an empty SQLite database and point DB_PATH at it. Wait for snapshots produced after the pause. Compare the counts and any breakdowns from GET /v1 on both hosts before switching traffic. Keep their timestamps separate. Keep the same public origin or renew consent for the new destination.
