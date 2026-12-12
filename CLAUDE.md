# Great Ear

An ear-training PWA: melodic and harmonic intervals, chord qualities, scale degrees over a cadence, and chord progressions, with per-item stats. One maintainer builds it together with Claude Code, working through issues and pull requests.

Choices that aren't obvious from the code (pinned versions, accepted audit findings, repository settings) are recorded in `docs/decisions.md`; add an entry when you make one. Security incidents and near misses are recorded in `docs/security-incidents.md`.

`AGENTS.md` holds the review rules for Codex, which reads that file and not this one. It copies the rules a reviewer checks, so when you change one of those here, change it there in the same PR.

`README.md` is for people, including people new to development. Explain developer terms and concepts that may be unfamiliar when they come up, and say why a step is done, not only what it does.

## Stack

- TypeScript, Vite and React, shipped as a PWA.
- Audio: the Web Audio API through Tone.js, using sampled piano rather than raw oscillators.
- Music theory: Tonal (`tonal` on npm). Use it for interval, chord and scale logic instead of hand-rolling the maths.
- Tests: Vitest for unit tests, Playwright (Chromium) for end-to-end tests.
- Node version: whatever `.nvmrc` pins.
- TypeScript stays on 6.0.x until typescript-eslint supports 7 (see `docs/decisions.md`).

## Commands

CI runs exactly these scripts. Run the relevant ones before saying a task is done. CI's `audit` job also runs `scripts/audit.mjs` and `npm audit signatures`, and its `secrets` job scans the git history with gitleaks. When `hosting/` changes, the `audit` job checks it too.

| Command                | Runs                                                             |
| ---------------------- | ---------------------------------------------------------------- |
| `npm run lint`         | ESLint                                                           |
| `npm run format:check` | Prettier in check mode (`npm run format` fixes)                  |
| `npm run typecheck`    | `tsc --noEmit`                                                   |
| `npm run test`         | Vitest with coverage                                             |
| `npm run build`        | `vite build` into `dist/`                                        |
| `npm run e2e`          | Playwright against `vite preview`; needs a fresh `npm run build` |

Install with `npm ci`. Use `npm install` only when deliberately changing dependencies (see Dependencies). On a new machine, `npx playwright install chromium` downloads the browser `e2e` needs.

Prettier also checks Markdown, so run `npm run format` after editing docs.

## Layout

- `src/core/`: pure functions for question generation, answer checking, scheduling and stats. No audio, DOM or React imports. Most unit tests live here.
- `src/audio/`: turns core output (note events with pitch, start time and duration) into sound with Tone.js.
- `src/ui/`: React components.
- `e2e/`: Playwright specs.
- `hosting/`: `wrangler` (Cloudflare's deploy tool) and its configuration, with a lockfile of its own so the app's install stays small. `scripts/hosting-files.mjs` adds the headers and version files to `dist/`, and `scripts/smoke-site.mjs` tests a deployed copy.
- `docs/`: the decision log and the security incident log.

Imports flow one way: `ui` → `audio` → `core`. Nothing in `core` imports from `audio` or `ui`. ESLint enforces this for `src/core/` with a `no-restricted-imports` rule; don't loosen it.

## Testing rules

- New logic in `src/core/` gets unit tests in the same PR.
- Before adding a browser test, ask: what could break for a learner that the existing tests would miss? Scoring, weighting and note spelling belong in unit tests. The browser is for what a learner sees or does, such as a button moving under their finger, or an answer becoming available before playback finishes.
- Never weaken, skip or delete an existing test to get a green run, and never commit `.only` or `.skip`. If a test looks wrong, stop and explain why instead of changing it.
- A test may stop checking a detail of how the code works inside, which no user could notice (for example how many random numbers a question draws), when the maintainer asks for it. The PR description names each check removed, says why, and says the maintainer asked for it. That isn't weakening; anything a user could notice still is, such as how often a question comes up.
- Test audio at the scheduling layer: assert on the note events the scheduler emits, never on sound output.
- End-to-end tests run headless Chromium with `--autoplay-policy=no-user-gesture-required`.

## Definition of done

- `lint`, `format:check`, `typecheck`, `test`, `build` and `e2e` all pass locally.
- New behaviour has tests, and no existing test was weakened or removed, except checks on details no user could notice that the maintainer asked to remove (see Testing rules).
- No dependency was added, removed or upgraded without the maintainer's approval.
- The PR description says what changed, why, and how it was tested.
- If the change affects how the app is built, tested, deployed or secured, or what it does with people's data, the About page (`src/ui/About.tsx`) is updated in the same PR, so it stays true. It's public: describe the approach in general terms, never host names, servers or network details. The exceptions are the site's own public addresses: `greatear.app`, the public test copy `staging.greatear.app`, and the old address `ear.marsal.io`, which redirects to `greatear.app`.

## Git and pull requests

- Never commit to or push `main`. Work on a branch named `feat/…`, `fix/…`, `chore/…` or `docs/…` and open a PR into `main`.
- Write commit messages and PR titles as Conventional Commits (`feat: …`, `fix: …`). PRs are squash-merged, so the PR title becomes the commit on `main`.
- PR titles are public: the app's "What's new" page lists them (`scripts/metrics.mjs`). Write them in plain words for a reader of the site, and never name host names other than `greatear.app`, `staging.greatear.app` and `ear.marsal.io`, servers, networks, credentials or other infrastructure details.
- Commits Claude writes or helps with end with `Co-Authored-By: Claude <noreply@anthropic.com>`, so each one shows Claude took part. PR descriptions, issues and comments get no Claude signature. `.claude/settings.json` sets both.
- One issue per PR. Keep changes to what the issue asks for, with no drive-by refactors.
- Don't merge PRs. The maintainer reviews and merges them.

## Dependencies

- Ask before adding, removing or upgrading any dependency. Say which package, why it's needed and what the alternatives are.
- Check the exact package name before installing; look-alike and typo-squatted packages exist.
- Look up current versions in the registry instead of assuming them from memory. Pin exact versions, and propose the newest release that is at least 14 days old unless a fix is needed sooner.
- Check peer dependencies for compatibility before proposing a version.
- Commit `package-lock.json` changes together with the `package.json` change that caused them.
- In docs, name where a version is pinned rather than the number, except to record the version a decision was made or checked with. Then a version update needs no doc changes (see the top of `docs/decisions.md`).
- Dependabot proposes updates as PRs; the maintainer approves them by merging. When fixing a Dependabot PR, push only the paired change it needs (the `e2e` Playwright image for `@playwright/test`, `.nvmrc` for the node image) or the code changes a major version requires. Don't change its version choices.
- **Dependabot triage is standing work (decided 2026-12-11, `docs/decisions.md`).** In a working session, without asking each time, Claude may:
  - keep the next PR the maintainer intends to merge up to date: comment `@dependabot rebase`, and leave the others until their turn. When checks are missing, find out why first. Use `@dependabot recreate` only when nothing was added to the branch, or the additions can be reapplied, because it drops them;
  - check each one: the release notes and changelog for breaking changes, peer dependencies, the 14-day age (security updates are exempt), and CI on the final commit;
  - push the paired change or major-version code changes above, after any rebase.

  Escalate, and look at the code that will actually run, when a PR brings a new install script, an unexpected new dependency, a change of publisher or provenance, or an Action used with write permissions.

  Report briefly: whether it's ready to merge, anything unusual, and whether it needs a prompt release. A security fix in what visitors are served (a library in the app) needs one, and the release's own smoke test shows that it's live. A fix in anything else (a build or lint tool, or the container image, which is no longer deployed) waits for the next release. Merging stays the maintainer's: it's the approval. Never enable auto-merge, never comment `@dependabot merge`, and don't use `@dependabot ignore …` or close a PR without the maintainer agreeing.

## CI and releases

- The required checks on `main` are the jobs `quality`, `audit`, `secrets`, `unit`, `build`, `e2e` and `container`. The branch ruleset refers to these names, so don't rename them without the maintainer's agreement.
- Every workflow runs on GitHub-hosted runners. Never add a self-hosted runner: on a public repository, a pull request from a fork could run code on it.
- CD (`cd.yml`) deploys every push to `main` to the public test copy, `staging.greatear.app`, and smoke-tests it. Never add a `pull_request` trigger to `cd.yml`.
- Release (`release.yml`) puts `main`'s newest commit live as `vX.Y.Z`: check, build, tag, deploy, smoke test, then publish the GitHub Release. Keep that order: the tag ties the version to one commit before anything is deployed, and a GitHub Release means the version passed on the live site. It accepts only a commit whose `staging` job passed. The maintainer starts it by hand. Never give it another trigger, never start or re-run it yourself, never remove the check on who started it from any of its jobs, and never move an existing `vX.Y.Z` git tag. Its version input is user input: pass it to scripts only through `env`, never with `${{ }}` inside `run` or `script`.
- The Cloudflare deploy tokens are in the GitHub environments `staging` and `production`. Each can edit only its own Worker (Cloudflare's name for a hosted project), and goes only to the step that runs `wrangler deploy`, never to a step that installs packages or builds the app. Domains and routes are managed in Cloudflare's dashboard, never in `hosting/wrangler.jsonc`. The live site's address for the smoke test is the repository variable `PRODUCTION_URL`.
- Rollback is done by the maintainer, in Cloudflare's dashboard.
- The `Dockerfile` and `docker/` are no longer published or deployed. CI's `container` job still builds them until they're removed.
- Ask before changing anything under `.github/workflows/` or the `Dockerfile`, and call those changes out in the PR description.
- In workflows: least-privilege `permissions`, `timeout-minutes` on every job, and no secrets in workflows triggered by `pull_request`. `pull_request_target` (which runs `main`'s copy of the workflow, with secrets) is allowed only with a checkout of the base branch, never the PR's code, and must never run anything from the PR.
- Every action is pinned to a full 40-character commit SHA, with the version in a comment (`actions/checkout@<sha> # v5.0.0`). Look the SHA up; never guess it. Only GitHub-made actions are allowed; a third-party action needs the maintainer's approval first.
- Never run `docker login` without first pointing `DOCKER_CONFIG` at a directory under `$RUNNER_TEMP`, and always log out and delete it in an `if: always()` step, so no credential outlives the job.
- The Dockerfile's Node base image must match `.nvmrc` (CI's `container` job fails otherwise): change both in the same PR, with a freshly looked-up image digest. Base images in the Dockerfile are always pinned by tag and digest.
- The `e2e` job's Playwright container image tag must match `@playwright/test` in `package-lock.json`: change both in the same PR, and look up the new image digest rather than guessing it.
- Never print, log or commit secrets, tokens or keys. If gitleaks flags something, stop and tell the maintainer; never add it to `.gitleaksignore` or use `gitleaks:allow` without their agreement.
- Record every security incident or near miss in `docs/security-incidents.md`, including your own mistakes, in the same session you find it: what happened, impact, how it was found, the fix, and what changes. Never include secret values, addresses, host names or how the project's machines are set up.

## When unsure

- Say what you don't know or haven't verified, such as a library version or API behaviour, instead of presenting a guess as fact.
- If something you need is missing (a script, a secret, access to a service), say so and stop rather than mocking or working around it.
