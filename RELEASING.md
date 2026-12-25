# Publishing the five npm packages

Publish all five packages **only through the public [GitHub Actions release workflow](https://github.com/btd/open-analytics/actions/workflows/release.yml)**, including the first release and any retries. Local builds, tests and tarball inspection are for rehearsal. Never publish from a workstation. Keep the release commit, [workflow source](.github/workflows/release.yml), run logs and npm provenance publicly inspectable.

## First release

The original `v0.1.0` run failed before npm accepted a package. Keep that tag intact. Use `stage-v0.1.0` for the reviewed retry with the same package contents.

1. Create a short-lived [stage-only npm token](https://docs.npmjs.com/about-access-tokens/) restricted to the `@btd` scope. Leave 2FA bypass disabled. Save it as `NPM_STAGE_TOKEN` in the GitHub `npm` environment. Allow the staging tag to access that environment.
2. Push `stage-v0.1.0` to run the public tests and stage the five packages with provenance. The token is passed only to this step. If the secret is missing, add it and rerun the failed job.
3. Review the [staged versions](https://docs.npmjs.com/staged-publishing/) on npm. New names may appear as `0.0.0-stage` until approval. Approve core first, then the four dependent packages with 2FA. If staging stopped partway through, check the pending versions before retrying.
4. Revoke the temporary token, delete the GitHub secret and configure trusted publishing for future releases.

## Subsequent releases

1. Confirm ownership of the `@btd` npm scope and the public source repository. Configure [npm trusted publishing](https://docs.npmjs.com/trusted-publishers/) for each package with repository `btd/open-analytics`, workflow filename `release.yml` and GitHub environment `npm`. Complete any first-publication setup required by the registry. Restrict release tags and environment access to maintainers.
2. Set the same stable version in every workspace and each dependency on core. Refresh the lockfile. Run `npm ci`, `npm test`, `node scripts/browser.js` and `npm pack --workspaces --dry-run`. Inspect the file lists and test the [packed modules](README.md#install-in-your-own-project) in a clean consumer project.
3. After review, pushing a tag such as `v0.1.1` triggers publication. The runner verifies versions, repository URLs and workspace directories in the committed package manifests, inspects the package contents and publishes with [npm provenance](https://docs.npmjs.com/generating-provenance-statements/). The workflow uses GitHub OIDC. No long-lived npm token is configured.
4. Verify the source commit and build workflow in the registry's provenance links. From a clean consumer install run `npm audit signatures` and verify the installed versions. Provenance identifies the build source and runner. It does not attest the behavior of an operator's deployed service.

The registry publishes packages individually. If a release stops partway through, check which versions exist before retrying. Never replace an already published version. If code needs changes, release a new coordinated version.
