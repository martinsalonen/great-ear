# Dependabot

Dependabot proposes dependency updates as pull requests. The configuration is [`.github/dependabot.yml`](../.github/dependabot.yml).

## What it proposes

- **npm packages, GitHub Actions and the Dockerfile's base images,** once a week.
- **Each update waits 14 days after its release** (a cooldown), so a hijacked release has time to be noticed before it's proposed. Security updates don't wait.
- **Grouped:** minor and patch npm updates come as one PR, and Actions updates as another. Major versions and `@playwright/test` each get their own.

## What it skips, and why

These are rules in `dependabot.yml`, so they're visible and reviewed like any other change:

- **TypeScript major versions,** until typescript-eslint supports the next one ([`decisions.md`](decisions.md)).
- **`@types/node` major versions,** which follow the Node version in `.nvmrc`.
- **Node major versions in the Dockerfile:** a new Node major is a deliberate change, made by hand.
- **nginx mainline versions:** the Dockerfile stays on nginx's stable branch. Even minor versions (1.30.x, 1.32.x) are stable, with fixes only; odd ones (1.31.x, 1.33.x) are mainline, with new features ([`decisions.md`](decisions.md)). The next even minor version is the time to move.

## Handling a PR

In a working session with the maintainer, Claude checks open Dependabot PRs without needing a separate request for each (`CLAUDE.md`, Dependencies). Nothing runs this automatically between sessions, so a new PR waits until the next one:

- **It keeps PRs moving:** it rebases ones that are stale or have no checks.
- **It reads** the release notes and changelog, and checks peer dependencies and the release's age.
- **It pushes paired changes:**
  - the `e2e` job's Playwright image for `@playwright/test`, whose browsers must match;
  - `.nvmrc` for the Node image, which CI's `container` job compares.
- **It reports** each PR as ready to merge, or as needing a decision.

The maintainer merges; merging is the approval. Neither Codex nor an automatic Claude review looks at Dependabot's PRs, so this check is the review.

**Several open PRs:** `main` requires a branch to be up to date before merging, so after one merge the others fall behind. Merge one at a time, and let Dependabot rebase the next (`@dependabot rebase`).

**Release promptly** when a security fix reaches what visitors are served: nginx, or a package in the app itself. A fix in a build-only tool, such as the Node image or a lint package, can wait for the next release.

## Useful comments on a Dependabot PR

| Comment                                 | Effect                                                    |
| --------------------------------------- | --------------------------------------------------------- |
| `@dependabot rebase`                    | updates the branch with `main`                            |
| `@dependabot recreate`                  | rebuilds the PR, dropping any commits added to it         |
| `@dependabot ignore this minor version` | no more PRs for that minor line (prefer a config rule)    |
| `@dependabot ignore this major version` | no more PRs for that major version (prefer a config rule) |

An ignore given by comment is stored in Dependabot, not in the repository. Put lasting ones in `dependabot.yml` too.
