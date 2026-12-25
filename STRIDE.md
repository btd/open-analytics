# STRIDE threat model for Open Analytics

**Proposed risk decisions** for a voluntary, anonymous collector used for broad trends. These recommendations do not record operator approval or certify a deployment. Priority describes the consequence of a threat. The decisions below specify which consequences we can live with and under what conditions.

This review applies [Microsoft's STRIDE categories](https://learn.microsoft.com/en-us/azure/security/develop/threat-modeling-tool-threats) to the supplied source and example configuration. It assumes public internet access, anonymous writes and public reads as described in [TRUST.md](TRUST.md). The priorities below reflect impact and exposure under that contract. They are design risks, not evidence of incidents. Live infrastructure, account permissions, deployed binaries, dependencies and actual retention were outside the review.

## Risks to accept by design

| Risk | Why accept it | Limit of acceptance |
| --- | --- | --- |
| S1, T1 · Fabricated, repeated or missing events | Counting accepted requests without tracking contributors preserves anonymity at the application layer. A shared key in a distributed client would give little assurance. | Label results as request counts. If a decision depends on genuine users, payments, rankings or access, exclude this data from that decision. |
| I1 · Public single counts and changes between snapshots | Downloadable, inspectable totals are the product. Anyone can retain them indefinitely. | The project maintainer must be comfortable publishing a single event, its full attribute combination and its approximate timing. Omit the event if that test fails. Review again when projects or dimensions are added. |
| I2, R1 · Some trust in hosts and operators | The receiving service observes connection metadata. Published source and history cannot prove what ran or what was deleted. | Accept visibility only with documented providers, handling and retention. Keep collection off if these are unknown. Use separate deployments when cross-project correlation is unacceptable. |
| D1 · Occasional loss and temporary gaps | Analytics is optional. Dropping submissions keeps application behavior independent of collector availability. | Keep sends bounded with no retry or persistent queue. Disclose gaps. Revisit shared hosting if one project repeatedly disrupts others. |

## Risks to reduce

These are proposed actions, not controls verified in production.

| When and owner | Action | Evidence of completion |
| --- | --- | --- |
| Before opt-in · integration maintainer · I1, I2 | Review the actual event matrix and fix the destination in the integration. Test withdrawal and privacy overrides in the shipping app. | A reviewed example request for each event and a network trace showing zero collector requests after withdrawal. |
| Before public writes · operator · I2, E1 | Check proxy and provider logging, backup retention and effective deployment grants. Keep production credentials out of documentation jobs. | Redacted settings and a permissions review showing who can deploy, edit counters and publish history. |
| First code change · collector maintainer · I2, R1 | Prevent accidental demo mode on Workers. Add a production configuration check for Node deployments and require the public history and run links for production writes. Preserve the local demo. | Tests show incomplete production configuration denies writes, a pause always wins, public reads remain available with a valid snapshot and local demo still works. Document the rollout for existing deployments first. |
| At launch · operator · D1, D2 | Monitor aggregate quotas, refresh failures, row count and snapshot age. Exercise the write pause and stale-report recovery. | An alert fires for a snapshot older than two hours or an unavailable report. A drill confirms that a failed refresh preserves the last good snapshot while available. |
| Before capacity runs out · collector maintainer · D2 | Review capacity when estimated retained rows reach 70% of the row cap. Reforecast on registry changes. | A tested migration preserves historical exports and keeps interactive reads off the database. Avoid silently deleting older rows or publishing partial totals. |
| Each release or correction · release maintainer · T1, R1 | Review changes to storage and release permissions. Publish dated corrections and compare independent copies of historical totals. | A reader can reconcile affected dates and changes with a reviewed release or correction record without contributor-level logs. |

The capacity threshold is a planning recommendation. Compare the catalog’s `maxRetainedRows` with the row cap. A growing backlog beyond the estimate can indicate missed compaction. Check the last successful refresh and the [retention policy](OPERATIONS.md#changing-aggregation).

## Assets and trust boundaries

Protect the contributor's consent and activity metadata, the meaning and freshness of totals, shared service capacity, deployment authority and the public record of changes.

| Boundary | Data and authority crossing it | Existing safeguards |
| --- | --- | --- |
| B1. Host app → client → network | The app selects the collector, event and consent state. A contributor trusts the app to honor withdrawal. | [Shared validation](core/client.ts) requires explicit opt-in and registered values. [Browser](clients/browser/index.ts) and [CLI](clients/node/index.ts) check privacy preferences, reject redirects and time out. |
| B2. Internet → collector → database | Anyone can submit an empty POST with attributes in the URL. The collector chooses the UTC period and increments one counter per grouping. | [Handler](core/server/service.ts) checks privacy headers, length, body, registry, duplicate keys, deployment state and budget. [SQL](core/server/store.ts) uses bound values and an atomic increment. |
| B3. Database → publisher → public readers | [Node](server/node/index.ts) refreshes SQLite results in memory at startup and hourly. The [Worker](server/cloudflare/index.ts) publishes D1 results to KV on schedule. Anyone can archive reports. | [Publisher](core/server/report.ts) validates stored rows. Reads use a fixed snapshot, check registry compatibility and avoid live database scans. Responses allow five minutes of public caching. |
| B4. Maintainers and providers → runtime and history | Releases control code, bindings and disclosures. Infrastructure can observe requests. Operators can change stored data. | [Disclosure](core/server/disclosure.ts) selects public fields. [Deployment tooling](scripts/deployment.ts) compares declarations with recorded observations. |

## Threat register

**High** calls for a decision before public use because exposure can be irreversible or affect the whole deployment. **Medium** calls for operating controls and monitoring. Reassess if totals influence consequential decisions.

| ID and priority | Scenario and consequence | Treatment and verification |
| --- | --- | --- |
| I1 · Information disclosure · High · B1–B3 | A reader comparing successive snapshots can narrow a rare event to a refresh interval. Daily buckets include single observations. Outside knowledge can associate activity with a person. | Review every combination in [projects.ts](examples/projects.ts) at count one. Remove sensitive dimensions before collection. Compare consecutive synthetic exports, including the unfiltered export, during review. A filter-only restriction would leave the full export public. |
| I2 · Information disclosure · High · B1, B4 | A host app can choose any valid HTTPS origin. A proxy or provider may retain the event URL alongside address, headers and timing even though [the database](core/schema.sql) holds only counters. | Pin the disclosed origin in each integration. Verify silence after withdrawal and inspect a synthetic request across proxy, tracing and backup systems. Document retention and disable unnecessary capture before enabling writes. |
| E1 · Elevation of privilege · High · B4 | If a build or history-publishing identity also has production deployment rights, compromise of that identity could turn a documentation change into control of collection. Actual grants are unknown. The collector exposes no public administrator role. | Separate history, build and deployment permissions. Restrict production bindings to the intended environment. Review effective grants and verify that the history job has no production write authority. |
| D1 · Denial of service · Medium · B2–B3 | Traffic can consume a project's shared budget and crowd out legitimate events. [Node limits](server/node/limiter.ts) are per process. [Worker limits](server/cloudflare/wrangler.example.toml) include a cross-project write budget per location. Rejected traffic still consumes resources. | Monitor aggregate rejections, invocations and storage usage without visitor identifiers. Isolate projects with different availability needs. Rehearse pausing writes while reads continue using [OPERATIONS.md](OPERATIONS.md). |
| D2 · Denial of service · Medium · B3 | A single incompatible row or more than 10,000 rows stops publication for all projects. Writes can continue while readers see old totals. Without a usable snapshot, reports return 503. | Alert on refresh failure, row growth and snapshot age over two hours. Test the limit and one row beyond it, both with and without a previous snapshot. Plan partitioning before reaching capacity. |
| S1 · Spoofing · Medium · B1–B2 | A submission can appear to come from a genuine integration. Any website or CLI can submit events. The collector cannot establish client identity or consent. | Accept for low-stakes trends only. Label exports as accepted requests. Verify that documentation and downstream dashboards make no unique-user or adoption claims. |
| T1 · Tampering · Medium · B2–B3 | Repeated valid events distort totals. A privileged database or KV writer can also change published results. The registry check on read does not authenticate snapshot contents. | Restrict storage writes, separate environments and compare independent archives for unexpected changes to past days. Publish corrections. Do not use totals for payouts or access decisions. |
| R1 · Repudiation · Medium · B4 | A disputed release or correction cannot be reconstructed from current declarations alone. Matching a history entry does not prove which code ran or what was logged. | Protect history with review, retain release evidence and record operator, time, reason and affected dates for corrections. Reconcile the public record with deployment logs. Keep contributor identities out of this audit trail. |

## Operational decisions

1. **Before enabling writes**, complete I1, I2 and E1. Check that LOCAL_DEMO is absent in production. The [state logic](core/server/disclosure.ts) permits demo writes without complete disclosures. History and run links are also outside the completeness check. Verify them separately against [the publication procedure](TRUST.md#public-deployment-history).
2. **Before relying on reports**, set the D1 and D2 alerts. The sample registry allows 4 build combinations, 2 check combinations and 2 editor combinations per UTC day. The example policies retain at most 526 rows after a successful refresh. Validation rejects configurations exceeding the [10,000-row cap](core/validate.ts). Monitor missed refreshes because expired rows accumulate until compaction. Recalculate when adding dimensions. Repeated increments of existing combinations do not consume additional rows.
3. **At release review**, check S1, T1 and R1 with downstream consumers. If authenticated provenance becomes necessary, revisit the anonymous collection contract before changing clients.

## Verification scope

Run `npm test` before release. [Analytics tests](test/analytics.test.js) exercise consent, rate limits, privacy preferences, storage failures and pausing. [Budget tests](test/budgets.test.js) cover snapshot access and shared limits. [Deployment tests](test/deployment.test.js) cover history comparisons. The budget tests also check that the publisher accepts 10,000 synthetic rows and rejects 10,001. Recovery scenarios and operational checks remain recommendations. Local tests cannot establish production permissions, retention or deployed behavior.
