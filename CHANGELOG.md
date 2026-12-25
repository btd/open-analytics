# Changelog

All five Open Analytics packages share a version. Each client and server depends on the matching version of `@btd/oa-core`.

## [0.1.1](https://github.com/btd/open-analytics/compare/v0.1.0...v0.1.1) — 2026-12-25

The first release published through [GitHub Actions](https://github.com/btd/open-analytics/actions/runs/51801246176) using npm trusted publishing. Each package has a signed provenance statement linking its build to the [tagged source](https://github.com/btd/open-analytics/tree/v0.1.1).

Runtime behavior, public APIs and the database schema are unchanged. No migration is required.

| npm package | Provenance |
| --- | --- |
| [@btd/oa-core](https://www.npmjs.com/package/@btd/oa-core/v/0.1.1) | [Sigstore entry 4584221852](https://search.sigstore.dev/?logIndex=4584221852) |
| [@btd/oa-client-browser](https://www.npmjs.com/package/@btd/oa-client-browser/v/0.1.1) | [Sigstore entry 4584222756](https://search.sigstore.dev/?logIndex=4584222756) |
| [@btd/oa-client-node](https://www.npmjs.com/package/@btd/oa-client-node/v/0.1.1) | [Sigstore entry 4584223800](https://search.sigstore.dev/?logIndex=4584223800) |
| [@btd/oa-server-cloudflare](https://www.npmjs.com/package/@btd/oa-server-cloudflare/v/0.1.1) | [Sigstore entry 4584224566](https://search.sigstore.dev/?logIndex=4584224566) |
| [@btd/oa-server-node](https://www.npmjs.com/package/@btd/oa-server-node/v/0.1.1) | [Sigstore entry 4584225317](https://search.sigstore.dev/?logIndex=4584225317) |

## [0.1.0](https://github.com/btd/open-analytics/tree/v0.1.0) — 2026-12-25

Initial public release.

- Added typed project definitions with fixed attribute values, explicit breakdowns and per-project retention.
- Added opt-in clients for browsers and Node.js CLIs. The browser client respects Global Privacy Control and Do Not Track.
- Added self-hosted collectors for Cloudflare Workers with D1 and KV, and Node.js with SQLite.
- Added a public JSON catalog and hourly snapshots of aggregate counters. Reports support attribute filters and full exports.

The [first automated publish](https://github.com/btd/open-analytics/actions/runs/51798950430) failed npm authentication. All five packages were published manually from the tagged source as a one-time exception. Version 0.1.0 has no GitHub Actions provenance.
