# A public deployment repository

Use a separate public GitHub repository for one collector. Keep the TypeScript definition, dependencies, public settings and deployment history under review. The examples use Node.js 24.14+ and a branch named main. They assume a dedicated database and a dedicated HTTPS origin. The [trust contract](../TRUST.md) applies even to a count of one.

## Create the repository

Until the packages are published, run `npm ci && npm test` in the library checkout and [pack the workspaces](../README.md#install-in-your-own-project). In an **empty** operator repository, set the path and choose one adapter.

```sh
library=/absolute/path/to/open-analytics
adapter=cloudflare # or node
mkdir -p .github/workflows docs vendor
cp "$library/deploy/projects.ts" "$library/deploy/preflight.ts" "$library/deploy/deployment.ts" .
cp "$library/deploy/$adapter.ts" analytics.ts
cp "$library/deploy/$adapter.yml" .github/workflows/deploy.yml
cp "$library/LICENSE" .
printf '[]\n' > docs/deployments.json
printf 'node_modules/\n.wrangler/\n.env*\n.dev.vars*\nrelease.env\n*.sqlite*\n' > .gitignore
npm init -y
npm pkg set type=module license=MIT
npm pkg set private=true --json
cp "$library/dist/open-analytics-core-0.1.0.tgz" "$library/dist/open-analytics-server-$adapter-0.1.0.tgz" vendor/
npm install --ignore-scripts ./vendor/*.tgz
node preflight.ts --new https://analytics.example.org paused
```

Commit the two public tarballs with the lockfile so a clean runner can use `npm ci`. Link to the exact library source revision used to build them. After publication install core and your server directly at matching pinned npm versions. Replace the sample in [projects.ts](projects.ts) with your own [reviewed definitions](../CONFIGURATION.md). The same `config` goes to either adapter. Keep public settings free of secrets.

Create a GitHub environment named `production` and set `COLLECTOR_ORIGIN` to the HTTPS origin without a trailing slash. Review changes to all code and dependencies before running a deployment. Restrict production access to reviewed main revisions. The workflows append to `docs/deployments.json` via a regular push to main. If repository rules require a PR, adapt the final push to your review process. Keep deployments serialized. After the push, both workflows retry public verification for about six minutes to allow for caching. They compare the published file with the entire checked-out history and the latest observation with the live catalog. If this step fails, check the published file and the running deployment before retrying. The push may already have succeeded. A failed push leaves a gap in history. Recover it from the exact rollout checkout using `node deployment.ts record "$COLLECTOR_ORIGIN" ./projects.ts` with the latest history before proceeding.

## Cloudflare

```sh
npm install --save-dev --save-exact wrangler@4.177.0
cp node_modules/@open-analytics/server-cloudflare/wrangler.example.toml wrangler.toml
npx wrangler d1 migrations apply DB --local
node preflight.ts --local https://analytics.example.org paused
npx wrangler deploy --dry-run
```

[Provision the database, KV namespace, rate limit namespaces and hostname](../README.md#cloudflare-workers-d1-and-kv). Configure the route and disclosure fields in wrangler.toml, set PAUSE_WRITES to "true" for manual deployment safety and commit the file. The workflow overrides the pause flag, source, run and history links. Keep LOCAL_DEMO absent. Use the environment variable `CLOUDFLARE_ACCOUNT_ID` and the environment secret `CLOUDFLARE_API_TOKEN` for the relevant account and zone.

Run [Deploy collector](cloudflare.yml) from Actions with **paused** selected. It checks the public settings, bundles the Worker, checks historical counters before applying [D1 migrations](https://developers.cloudflare.com/d1/reference/migrations/), deploys, verifies the live catalog and commits an observation. Check the public root. Wait for the hourly publication and confirm GET /v1 contains the expected snapshot. Run again from the updated main branch with **enabled** selected. Use **paused** to stop counting. If preflight fails during an incident, disable the route directly and document the gap.

## Node.js

Copy `node_modules/@open-analytics/server-node/deployment.env.example` to `operator.env`. Keep only OPERATOR, CONTACT, HOSTING, LOG_RETENTION and BACKUP_RETENTION in this tracked file. Fill in the public disclosures. Keep DB_PATH on the host. Put [the service behind a TLS proxy](../README.md#nodejs-and-sqlite).

Run [Prepare or record Node collector](node.yml) with **prepare** and **paused**. Check out the exact revision on your host, run `npm ci --ignore-scripts` and download the generated public `release.env` artifact. Review it before starting the process. Use a persistent directory owned by the service user.

```sh
export DB_PATH=/var/lib/analytics/analytics.sqlite
export COLLECTOR_ORIGIN=https://analytics.example.org
node preflight.ts --new "$COLLECTOR_ORIGIN" paused
node --env-file=operator.env --env-file=release.env analytics.ts
```

Use `--new` only for an empty installation or a configuration-only CI check. For existing data always run `node preflight.ts "$DB_PATH" "$COLLECTOR_ORIGIN" paused` on the host before startup. The database opens read-only during this check. Run the server under your own service manager. Ensure inherited settings do not override the reviewed files.

Run **record** at the same commit and state. After a successful snapshot newer than the observation, repeat **prepare**, host preflight, restart and **record** with **enabled**. Use `enabled` as the last preflight argument too. The runner has no access to the host or its SQLite database.

## Upgrades

1. Preserve previous observations. When adopting an existing deployment, record its current configuration first. Pause ingestion and back up the database before migration. A pause still allows compaction.
2. Update the dependency pins and lockfile. Review the [Node migrations](../server/node/migrations) or [Worker migrations](../server/cloudflare/migrations). Copy the template's `migrations_dir` setting into older Worker configurations. SQLite tracks the version with `PRAGMA user_version` in a transaction. Wrangler tracks the applied D1 filenames. Version one preserves existing counters. Append new migrations without editing applied ones.
3. [Preflight](preflight.ts) reads up to 10,001 counters, validates them against the proposed definitions, and prints current rows and the estimated maximum after compaction. It rejects removed projects, events or choices, changed breakdowns and retention changes. For an intentional breaking change, plan a [separate reviewed migration](../OPERATIONS.md#changing-aggregation) or deploy a new database and preserve the original public archive. Row estimates do not guarantee runtime or cost limits.
4. Deploy changed definitions paused. Enabling requires matching recorded definitions, deployment metadata (including the Worker version when applicable) and a snapshot newer than the last observation and less than two hours old. Check public disclosures, report totals and history before enabling clients. Verify independently with `node deployment.ts verify "$COLLECTOR_ORIGIN"`. A record compares declarations and cannot prove which code ran.
5. For recovery, pause traffic, restore compatible code and data from the reviewed backup if necessary, verify totals and append a new observation. Reverting code alone cannot recover compacted detail.
