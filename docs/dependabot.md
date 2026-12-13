# Dependabot

Dependabot proposes dependency updates as pull requests. The configuration is [`.github/dependabot.yml`](../.github/dependabot.yml).

## What it proposes

- **npm packages and GitHub Actions,** once a week. `wrangler`, the deploy tool, has its own folder and lockfile (`hosting/`), so it gets its own PRs.
- **Each update waits 14 days after its release** (a cooldown), so a hijacked release has time to be noticed before it's proposed. Security updates don't wait.
- **Grouped:** minor and patch npm updates come as one PR, and Actions updates as another. Major versions and `@playwright/test` each get their own.

## What it skips, and why

These are rules in `dependabot.yml`, so they're visible and reviewed like any other change:

- **TypeScript major versions,** until typescript-eslint supports the next one.
- **`@types/node` major versions,** which follow the Node version in `.nvmrc`.
- **Node itself:** Dependabot isn't set up to update `.nvmrc`, so a new Node version, security fixes included, is a change made by hand. Node only builds and tests the app; visitors never run it.

## Handling a PR

Every Dependabot PR is checked before it's merged. Nothing does this automatically, so a new PR may wait a while:

- **Keep the next PR to merge up to date** with `@dependabot rebase`, and leave the others until their turn.
- **Read** the release notes and changelog, and check peer dependencies and the release's age.
- **Push paired changes:**
  - the `e2e` job's Playwright image for `@playwright/test`, whose browsers must match.
- **Decide** whether it's ready to merge, and whether it needs a prompt release. An unusual release (a new install script, an unexpected new dependency, a new publisher, an Action with write permissions) gets a closer look at the code that will actually run.

The maintainer merges; merging is the approval. This check is the only review these PRs get.

**Several open PRs:** `main` requires a branch to be up to date before merging, so after one merge the others fall behind. Merge one at a time, and refresh only the next one with `@dependabot rebase`. Refreshing all of them after every merge only repeats work. Commits added to a Dependabot branch (the paired changes) survive a rebase, but `@dependabot recreate` drops them.

**Release promptly** when a security fix reaches what visitors are served: a library in the app itself. The release's smoke test shows that the new version is live. A fix in a build-only tool, such as a lint package, can wait for the next release, unless the flaw could have affected a version already live. In that case, investigate and release again.

## Useful comments on a Dependabot PR

| Comment                                 | Effect                                                    |
| --------------------------------------- | --------------------------------------------------------- |
| `@dependabot rebase`                    | updates the branch with `main`                            |
| `@dependabot recreate`                  | rebuilds the PR, dropping any commits added to it         |
| `@dependabot ignore this minor version` | no more PRs for that minor line (prefer a config rule)    |
| `@dependabot ignore this major version` | no more PRs for that major version (prefer a config rule) |

An ignore given by comment is stored in Dependabot, not in the repository. Put lasting ones in `dependabot.yml` too.
