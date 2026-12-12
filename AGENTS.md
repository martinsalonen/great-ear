# Great Ear

An ear-training web app (TypeScript, React, Vite, Tone.js, Tonal). Codex is used here only to review pull requests. The full project rules are in `CLAUDE.md`. The review rules below copy the parts a reviewer needs, because Codex reads this file, not that one. Keep the two in step.

## Code Review Rules

Report a breach of any rule below as a P1 issue, and name the rule. Explain briefly why it matters: the maintainer is learning software development.

### Project rules

- **Tests:** new logic in `src/core/` comes with unit tests in the same PR. Flag any existing test that is weakened, skipped or deleted, and any `.only` or `.skip`. A check on a detail of how the code works inside, which no user could notice (for example how many random numbers a question draws), may be removed when the maintainer asked for it and the PR description names the check and says so. That isn't weakening: mention it in the review, but don't report it as P1. Report it as P1 if the description doesn't name it or doesn't say the maintainer asked, or if what it checked is something a user could notice, such as how often a question comes up. Audio is tested through the note events the scheduler emits, never sound output.
- **Layering:** `src/core/` must not import from `src/audio/` or `src/ui/`. Interval, chord and scale logic uses Tonal (`tonal`), not hand-written maths.
- **Dependencies:** any added, removed or upgraded package must be pinned to an exact version and named in the PR description, with `package-lock.json` changed in the same PR.
- **Workflows and `Dockerfile`:** changes must be called out in the PR description. In workflows: GitHub-hosted runners only, never a self-hosted runner; actions pinned to a full 40-character commit SHA with the version in a comment, and only GitHub-made actions unless the maintainer approved a third-party one; least-privilege `permissions`; `timeout-minutes` on every job; no secrets in workflows triggered by `pull_request`; `pull_request_target` only with a checkout of the base branch, never running anything from the PR. `cd.yml` must never get a `pull_request` trigger. A Cloudflare deploy token goes only to the step that runs `wrangler deploy`, never to a step that installs packages or builds the app. `hosting/wrangler.jsonc` names no domains or routes. The release workflow must keep only its manual trigger and the check on who started it in every job, must accept only a commit whose `staging` job passed, must tag before it deploys and publish the GitHub Release only after the smoke test, must never move an existing `vX.Y.Z` tag, and user input reaches scripts only through `env`, never `${{ }}` inside `run`. `docker login` only after pointing `DOCKER_CONFIG` at a directory under `$RUNNER_TEMP`, with an `if: always()` step that logs out and deletes it. Base images are pinned by tag and digest; the Node image matches `.nvmrc`, and the `e2e` Playwright image matches `@playwright/test`.
- **Secrets:** no secrets, tokens or keys in code, docs, logs or tests.
- **Public text:** PR titles (shown on the app's "What's new" page), the About page (`src/ui/About.tsx`) and the security incident log must not name host names other than `greatear.app`, `staging.greatear.app` (its public test copy) and `ear.marsal.io` (its old address, which redirects there), servers, networks, credentials or other infrastructure. If a change affects how the app is built, tested, deployed or secured, or what it does with data, `src/ui/About.tsx` must be updated in the same PR.
- **The rules themselves:** a PR that changes this file or `CLAUDE.md` changes the review rules. Say so, and review that change as carefully as code.

### Music theory and teaching

- **Correct content:** interval names, note spellings (for example augmented 4th versus diminished 5th), scale contents and chord qualities must be right. Flag hand-written theory that Tonal could provide.
- **Answerable only by ear:** an exercise must not be answerable without listening. Flag shortcuts such as a fixed root that lets pitch alone tell the answers apart, answers in a predictable order or position, or visual and timing cues that give the answer away.
- **Order of material:** new material should come in gradually, with clearly different items before similar ones. Flag steps that introduce several new or easily confused items at once.
- **Feedback that teaches:** after a wrong answer, the learner should be able to hear what was played and what they chose. Stats must count what they say they count.

### UX and accessibility

- **Next step is clear:** a beginner can tell what to do next. Musical terms (such as "melodic" and "harmonic") are explained where they appear. Wording is plain and consistent with the rest of the app.
- **Small screens and stable layout:** works at 360 px wide without sideways scrolling. Text that changes, such as names and counts, must not wrap or shift the layout.
- **Keyboard and screen reader:** everything works with a keyboard, with visible focus. Controls have accessible names, and results are announced to screen readers.
- **Not by colour alone:** right and wrong, progress and state are shown by more than colour.
