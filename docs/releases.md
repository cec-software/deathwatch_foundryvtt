# Releases

Pushes to `main`, including merged pull requests, trigger the [release workflow](../.github/workflows/release.yml). [GitVersion.yml](../GitVersion.yml) controls the release version using version tags and commit messages. The workflow runs tests, validates and compiles the compendiums, then publishes a GitHub Release and tags the commit. If a newer push arrives before publication, the older build skips publishing.

| Text in the commit message | Next release from `v0.1.0` |
|----------------------------|----------------------------|
| No marker or `+semver: patch` | `v0.1.1` |
| `+semver: minor` | `v0.2.0` |
| `+semver: major` | `v1.0.0` |

For an untagged repository starting at `0.0.2`, use `+semver: minor` on the first release commit to publish `v0.1.0`.

For a squash merge, include the marker in the final squash commit message. For a merge commit, put it in the merge commit message to make the intended bump explicit. To release `v1.0.0` from any `0.x.y` release, merge with a message such as `Release Deathwatch 1.0 +semver: major`.

The GitHub Release contains `system.json` and `deathwatch.zip`. The ZIP includes the same manifest at its root and the compiled `packs/` directories. Use the release asset for manual installation. GitHub's automatic source archive only includes tracked files.
