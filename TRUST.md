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
