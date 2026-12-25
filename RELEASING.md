# Publishing the five npm packages

Publish all five packages **only through the public [GitHub Actions release workflow](https://github.com/btd/open-analytics/actions/workflows/release.yml)**, including retries. Local builds, tests and tarball inspection are for rehearsal. Never publish from a workstation. Keep the release commit, [workflow source](.github/workflows/release.yml), run logs and npm provenance publicly inspectable.

## Release history

The [changelog](CHANGELOG.md) records the manual 0.1.0 exception and links to the provenance of the first trusted release. Add release notes for each version, including any migration steps. After publication, link the public workflow run and the package provenance records.

## Subsequent releases

1. Confirm ownership of the `@btd` npm scope and the public source repository. Configure [npm trusted publishing](https://docs.npmjs.com/trusted-publishers/) for each package with repository `btd/open-analytics`, workflow filename `release.yml` and GitHub environment `npm`. Enable the npm publish action for each package. Restrict release tags and environment access to maintainers.
2. Set the same stable version in every workspace and each dependency on core. Refresh the lockfile. Run `npm ci`, `npm test`, `node scripts/browser.js` and `npm pack --workspaces --dry-run`. Inspect the file lists and test the [packed modules](README.md#install-in-your-own-project) in a clean consumer project.
3. After review, pushing a tag such as `v0.1.1` triggers publication. The runner verifies versions, repository URLs and workspace directories in the committed package manifests, inspects the package contents and publishes with [npm provenance](https://docs.npmjs.com/generating-provenance-statements/). The workflow uses GitHub OIDC. No long-lived npm token is configured.
4. Verify the source commit and build workflow in the registry's provenance links. From a clean consumer install run `npm audit signatures` and verify the installed versions. Provenance identifies the build source and runner. It does not attest the behavior of an operator's deployed service.

The registry publishes packages individually. If a release stops partway through, check which versions exist before retrying. Never replace an already published version. If code needs changes, release a new coordinated version.
