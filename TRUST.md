# Trust contract

A contributor should be able to answer four questions before enabling analytics.

1. What action triggers a request, and why is counting it useful?
2. Which bytes leave my device, and who receives them?
3. What survives the request, and what can other people learn from it?
4. How do I stop sending data and verify that it stopped?

## Requirements for a deployment

- Publish the exact client integration and server source, including changes, event definitions, deployment configuration with secrets removed, and build instructions. Link to immutable revisions. Identify the operator, hosting providers, retention periods including backups, and a contact for concerns.
- Show a request example before opt-in. Declining must leave the project fully functional. Disabling collection must stop future analytics requests, including discovery calls. Never silently expand a user's original consent.
- Keep event names, attribute keys and allowed values fixed in source. Never derive them from user input. Explain the purpose of each counter. Publish each project’s time windows and each event’s groupings. Disclose when attributes travel together even if only separate counts are retained. Review combinations of counters for sensitive inferences.
- Document every layer that can see requests. Check DNS, CDN, firewall, reverse proxy, tracing, crash reports, database diagnostics and backups. Disable unnecessary logs. Publish remaining metadata collection and retention. If these facts are unknown, resolve them before enabling collection.
- Make the public results downloadable without an account. Publish the exact counting rules. Report known gaps, spam and corrections.
- Review changes to collection, destinations, retention and publication in public before rollout. If deployed behavior diverges from the disclosure, pause ingestion and disclose the discrepancy and affected dates.

## Limits of inspection

A client can observe outgoing traffic and compare it with published code. A server can advertise a source revision while running different code. Neither a public repository nor a response header proves what the operator ran, logged or deleted. Independent hosting gives a project control over that choice. It does not remove the need for disclosure.

Even an empty HTTPS request exposes its timing and network address to the receiving infrastructure. A provider with TLS termination also sees the path and headers. A shared operator can correlate traffic across projects. Use separate deployments when that trust boundary is unacceptable.

## What the public counters support

- Counts describe accepted requests. They cannot establish unique users, genuine client execution, consent or adoption rates. An attacker can fabricate events or exhaust a shared budget. Never base payouts or access decisions on these totals.
- Public exports are mutable snapshots. Anyone can archive them and compare changes with the published registry and incident history. There is no independent proof of completeness or protection against operator edits. Disclose corrections alongside the original figures.
- A rare combination of attributes can identify a person's activity even without a user ID. Repeated reads can reveal timing. If a counter cannot safely be public at a count of one, leave it out.
- Treat browser privacy preferences as an override. Check the client locally without contacting the collector. Keep the browser and CLI consent choices independent.

## Public deployment history

Keep the collector JSON-only. Publish the release process, dependency lockfile, schema, client integrations and redacted infrastructure configuration in the public source repository. Make the deployment job public and review its logs for sensitive output. Use a protected branch with review for the history. Exclude documentation-only commits from automatic collector deployments to avoid a redeploy loop.

### Publish

Run the helper from your deployment checkout root. For a separate deployment repo, copy [deploy/deployment.ts](deploy/deployment.ts), install core and start with `[]` in `docs/deployments.json`. In this workspace run `npm ci` and `npm run build` first. The recorder imports the tracked local TypeScript module you specify. Use only reviewed code that exports the same `projects` object passed to the server. For the demo, use `./examples/projects.ts` (which exports `definitions`). Verification never imports the operator's project module.

1. Configure [GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site) to publish from the public branch's /docs folder, or serve that folder on another static host. Only put public files there.
2. Set SOURCE_URL to a permalink ending in the full deployed commit ID (40 hexadecimal characters for SHA-1 or 64 for SHA-256). Set DEPLOYMENT_RUN_URL to the specific public deployment job and HISTORY_URL to the public deployments.json URL. Use HTTPS links without credentials, query strings or fragments. The recorder requires these links. Existing collectors can still run without the two new settings.
3. Deploy from a clean checkout. For Workers, enable the [version metadata binding](https://developers.cloudflare.com/workers/runtime-apis/bindings/version-metadata/) in server/cloudflare/wrangler.example.toml. The Worker reads the version ID from that binding. For Node, identify each release by its deployment job.
4. After the rollout, run the recorder from the deployed revision with the latest docs/deployments.json. For rollbacks, bring the current history into that checkout first. The command checks the reported revision against HEAD, compares project definitions and retention policies, then adds a local observation. It never pushes changes.
5. Review the diff for unexpected disclosures, then merge the updated file into the publishing branch without dropping entries from other deployments. Repeat after a pause, resumption, rollback or configuration change. Record failed deployments and gaps separately in the public incident log.

```sh
node scripts/deployment.ts record https://analytics.example.org ./projects.ts
git diff -- docs/deployments.json
```

### Verify independently

Anyone with Node.js 24.14+ and this repository can compare the live catalog against a chosen public copy of the history. Select the history URL independently. Omit the second URL to use the local checkout's copy.

```sh
node scripts/deployment.ts verify https://analytics.example.org https://example.github.io/repo/deployments.json
```

The latest observation for that origin must have a valid UTC timestamp and cannot be in the future. Verification reads the catalog and history. Snapshot freshness is checked separately by the [deployment preflight](deploy/preflight.ts) before enabling writes. A mismatch exits unsuccessfully. A match means the latest recorded declarations for that origin agree with the live response. The check does not authenticate the deployment job, examine provider settings, attest running code or prove an uninterrupted history. Inspect the linked job, release inputs and Git history separately. The public file is editable by its maintainers.
