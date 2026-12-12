# Decisions

Choices made along the way that someone reading the code later would otherwise have to guess at. Newest first. Each entry says what was decided, why, and when to revisit it.

**This is a reviewed copy.** The project started in a private repository, which used to deploy the live site. Entries there that are only about deployment and the project's own machines aren't copied here; the rest are shortened to the decision and the reason that still matters. Issue and pull request numbers from before the move are left out, as they point to the private repository.

**Version numbers in entries** are the ones a decision was made or checked with, and stay as written. The versions in use are wherever they're pinned: `package.json` and `package-lock.json`, `.nvmrc`, the `Dockerfile`, and the workflows' `uses:` and `image:` lines. So a version update, from Dependabot for example, doesn't change this file, unless it changes a decision.

## 2026-12-12: Releases deploy the live site from this repository, and images are no longer published

**Decision:** the Release workflow takes a version, builds `main`'s newest commit for production, and deploys it to Cloudflare Workers. CD no longer builds or publishes a container image. This replaces "How releases work" (2026-11-07) and "CD publishes one image per commit on `main`" (2026-11-06).

- **Built again, not reused:** the version and the environment are files in the build, so staging's copy can't be used as it is. Both builds use the same commit and lockfile, with the numbers on the About page worked out afresh. The release accepts only a commit whose `staging` job, deploy and smoke test, passed.
- **No commit to copy by hand:** it's the one the run started on, and stays the same when failed jobs are re-run.
- **The git tag comes before the deploy.** It ties the version to one commit, so a retry can't put other code live under the same number. A version that fails keeps its tag, and the fix gets the next number.
- **The GitHub Release comes last,** after the smoke test on the live site. So the newest one names the last version that passed, the one to go back to.
- **Only the maintainer, in every job:** GitHub can re-run a single job, so a check only in the first one could be skipped.
- **The live site's address is a repository variable,** `PRODUCTION_URL`, so a release can be rehearsed on another address and the switch needs no code change. It isn't in the `production` environment, so that the first job can check it before anything is tagged.
- **Rollback is Cloudflare's own,** in its dashboard: quick, and it needs no workflow.
- **The image's files stay for now,** with CI's `container` check, until the live site has moved. Images already published aren't removed.

**Not chosen:** a shared workflow for the steps CD and Release have in common. Two written-out copies are easier to follow, and a failed numbers job inside a shared one could count as a failed build. A change to the build steps in one needs making in the other.

**Revisit if:** the two copies drift apart, or someone besides the maintainer needs to release.

## 2026-12-12: A public test copy on Cloudflare, deployed on every merge

**Decision:** CD deploys every push to `main` to `staging.greatear.app`, served by Cloudflare Workers as static files, with no server code. It's the first step of moving the live site there; until then the live site still runs from the container image, and nothing about releases changes.

- **Why Cloudflare:** the app is only static files, and this serves them without a server to maintain, with our own headers. Deploying from this repository also makes the whole route visible in one place.
- **Public, not behind a login:** the code and every merged change are public already, and anyone can try what's coming. `X-Robots-Tag: noindex, nofollow` keeps it out of search results.
- **`wrangler` in `hosting/`, with its own lockfile:** it takes over 270 MB, more than everything else together, and only the deploy uses it. CI's `audit` job checks it when a change touches the folder; Dependabot watches it all the time. Version 4.171.0 is the oldest without a known high-severity advisory.
- **The token goes to one step.** One job builds, without it; another uploads the finished files. The token can edit only the staging Worker, and its GitHub environment works only from `main`. Install scripts are skipped, as uploading doesn't need them.
- **Headers have one source:** `scripts/hosting-files.mjs` writes Cloudflare's `_headers` file from `src/securityHeaders.ts`. It adds `Referrer-Policy` and `X-Robots-Tag`, which the live site gets from the hosting in front of nginx. Matching rules are joined, so `/assets/*` and the two version files first remove the general `Cache-Control`.
- **A missing file is a 404,** where nginx answers with `index.html`. Pages are picked by the URL fragment, so the app never asks the server for another path.
- **A smoke test of its own,** `scripts/smoke-site.mjs`: it waits until the new version shows, then checks every header. `scripts/smoke-image.sh` still tests the image.
- **Domains and routes stay in the dashboard,** so the token needs no access to them. `workers_dev` and `preview_urls` are set in the configuration, because a deploy overrides the dashboard for those.

**Consequence until the live site moves:** a release needs the commit's whole CD run to have passed, so a failed staging deploy also holds back a release of that commit. Re-run the failed job.

**Revisit when:** the live site moves, which ends the container image.

## 2026-12-11: Claude triages Dependabot PRs; merging stays with the maintainer

**Decision:** Claude keeps Dependabot PRs moving and checked without asking each time: rebasing or recreating stale ones, reading release notes and changelogs, checking peer dependencies and the 14-day age, and pushing the paired changes `CLAUDE.md` already allows. It then reports each PR as ready to merge or needing a decision. Merging, the approval, stays with the maintainer.

- **Why:** most of the work in a Dependabot PR is routine checking, and stale PRs sat without CI for a day. The approval is one click.
- **Not chosen:** GitHub auto-merge for Dependabot PRs once checks pass. A hijacked release would then reach the code with nobody reading it, which is the supply-chain risk the 14-day cooldown exists to catch.

**Revisit if:** the volume of Dependabot PRs makes the one click a burden.

## 2026-12-11: CI runs the browser tests on three workers

**Decision:** on CI, Playwright runs three workers instead of its default of two (`workers` in `playwright.config.ts`). Local runs keep the default.

- **Why:** CI's runner has 4 vCPUs, and Playwright's default is half of them. In a benchmark on #16, three paired re-runs against `main`'s own CI run for the same commit, three workers finished `e2e` sooner every time: 12, 12 and 22 s, a median of 12 s, with no failed or flaky test in any of the six runs. The rule was set before measuring: all three faster, a median saving of at least 10 s, and no new flaky tests.
- **Why the earlier speed-up isn't this:** before the repository went public, its runner had 2 vCPUs and Playwright used one worker; going public doubled both.
- **Not chosen:** splitting the tests over two runners (sharding), which needs a matrix and a job that collects the results for about 10 s more; installing the browser at run time instead of the pinned Playwright image.

**Revisit if:** a browser test turns flaky on CI. With `retries: 1`, it passes on retry and shows as "flaky" in the log, so check there first. Also revisit if the runner's size changes.

## 2026-12-10: The repository's front page: licence label, notices, description and topics

**Decision:** `LICENSE` holds only the standard MIT text. The piano samples' licence and the GitHub mark's notice are in `THIRD-PARTY-NOTICES.md`, linked from the README. The repository's settings give it a description, "Free, open-source ear training", the website `https://greatear.app`, and the topics `ear-training`, `music-education`, `music-theory`, `pwa`, `react`, `tonejs`, `typescript` and `web-audio`. The README opens with a screenshot (`docs/screenshot.png`) and a Feedback section.

**In the built app too (#14):** the build copies both files into `dist/`, served as `/LICENSE.txt` and `/THIRD-PARTY-NOTICES.txt` (`vite.config.ts`), so every copy of the app and every image carries the notices MIT asks for.

**Why:** GitHub labels a repository's licence only when `LICENSE` matches a standard text, so with the extra sections appended the sidebar showed none. Topics make the project findable in GitHub's search; the description and website are the first things a visitor reads.

**Revisit when:** a dependency or asset with its own licence is added (its notice goes in `THIRD-PARTY-NOTICES.md`), or the app's look changes enough that the screenshot misleads.

## 2026-12-10: A site header and footer for a public project, and "About" instead of "How is this built?"

**Decision:** the header holds the name, links to What's new and About, and GitHub's mark linking to the source. It names no one. The footer holds the build label, links to the licence, the source and a new issue, and the piano credit. The page `#/about` is now titled "About", and is written for people who use the app: what it is, an invitation to suggest ideas, privacy and the source, and last, briefly, how it's made, with the detail in folded cards. People are named by role, "the maintainer", with one link to the maintainer's GitHub account.

**Why:**

- **The page doesn't move.** The build label loads a moment after the page; in the header it pushed everything down. In the footer it moves nothing, and nothing left in the header waits for it, except on staging the "Staging" tag, which fits on the name's line.
- **What open-source apps usually show:** a source link with GitHub's mark at the top right, and licence and issue links at the bottom. A visitor wants to know what the app is and what it does with their data before how it's built.
- **Roles, not names,** so the text stays true if anyone else contributes, and the credit doesn't sit on every page.

**The mark** is Octicons' `mark-github` (24 px), copied unmodified from `primer/octicons` at commit `3f36397ea8dc694ec2e5f10440a8a1baa19acaa7`, under MIT; the notice is in `LICENSE`. An inline SVG rather than an image file, so it takes the text colour in light and dark mode, and it's hidden from screen readers: the link carries the name "Source code on GitHub".

**Feedback by email:** most people practising ear training have no GitHub account, so About and the footer also offer `feedback@greatear.app`. Cloudflare's Email Routing forwards it to the maintainer; there's no mail server. A role address rather than a personal one, like "the maintainer" in the text. The Privacy section says what happens to the emails.

**Not chosen:** a "Fork me on GitHub" ribbon, which covers content on a phone; keeping the build label in the header and reserving its space, which still takes a line for something few visitors need.

**Revisit when:** outside pull requests are invited (About's contributing text changes), or another maintainer joins.

## 2026-12-07: "In numbers" counts the private repository's pull requests and issues too

**Decision:** the card's pull request and `@claude` issue counts add the private repository's final counts (178 merged pull requests, 11 issues planned with `@claude`) to this repository's, and say how many came from before going public. `scripts/metrics.mjs` holds the two numbers as constants.

**Why:** both counts come from GitHub's API, which only knows this repository, while commits and releases come from git and carried over. Without the constants, the card would show 0 pull requests next to over a hundred commits.

**Not chosen:** letting the counts start at 0, which misleads; hiding them until they grow, which hides the project's history.

**Revisit when:** never, unless the private repository's counts turn out wrong; it receives no more application pull requests.

## 2026-12-07: The site's own domain, `greatear.app`, before this repository was published

**Decision:** the site moved from `ear.marsal.io` to `greatear.app` before this repository was published, so its first public commit, README and "How is this built?" page name the app's own address rather than a subdomain of a personal domain. The old address redirects permanently (301, keeping the path and query) through a Cloudflare rule, for good. Browsers keep the `#…` part, so old links to an exercise still land on it.

- **Stats start afresh:** settings, stats and course progress are saved per origin, so nothing carries over to the new address, and an app added to the Home Screen from the old one needs adding again. The "How is this built?" page and the release's "What's new" entry say so.
- **Why accept that:** only the maintainer and a few people they know used the app. Carrying data across would have needed new code on both addresses: a link can't reach an iPhone Home Screen app's separate storage, so it would have taken a copy-and-paste export and import.
- **Releases check the redirect:** every release and rollback checks that the old address still answers 301 to the same path on the new one.

**Not chosen:** a "We've moved" page that carries the data across by link or by copy and paste; moving after publication, which would have changed the public files and the new deployment soon after they were made.

**Revisit when:** the app has users who'd lose real progress in a future move; a data export and import would then be worth building first.

## 2026-12-07: Claude co-author lines in commits, no Claude signatures elsewhere, and no "Claude's share" figure

**Decision:** commits Claude writes or helps with end with `Co-Authored-By: Claude <noreply@anthropic.com>`, so each one shows Claude took part. PR descriptions, issues and comments written by Claude Code get no Claude signature. `.claude/settings.json` sets both. The "In numbers" card doesn't show "% of commits co-written by Claude".

- **How it got here:** on 2026-12-06 the maintainer turned off both the commit line and the signatures. A day later the commit line came back, before this repository was published, so the history keeps its lines. The commits from that one day have none.
- **The line names no model,** so it doesn't go stale when the model changes. Older lines name the model in use then.
- **Why the figure stays off:** it counted the lines, and that day's gap would make it slightly low. Counting some other way (a PR label, a branch name) was considered and not chosen.
- **What stays:** review bots sign their reviews as before. The card still shows how many issues were planned with `@claude`, and the "How is this built?" page still says the app is made together with Claude.
- **Older files:** a `metrics.json` from an earlier build may still have `claudeShare`. The page ignores it; a unit test and a browser test check that.

**Revisit when:** the maintainer wants Claude's part shown as a figure again, or the line gets in the way.

## 2026-12-01: The dev server's own names come from `.env.local`

**Decision:** `vite.config.ts` doesn't list any machine's names. Extra names the dev server answers to come from `DEV_HOSTS` in `.env.local`, which git and Docker ignore. The "What's new" filter's tests use made-up names.

**Why:** the code is public, and the names of a developer's machines don't belong in it. The guard against DNS rebinding is unchanged: exact names only, and none by default besides `.local`.

**Not chosen:** a shell variable only, which is forgotten in a new terminal (one set there still works).

## 2026-12-01: Publish the app from a new repository, with a rewritten history

**Decision:** the app's code is published in this public repository, `great-ear`, under the MIT License (the piano samples stay under CC BY 3.0). Its history was rewritten from the original private repository, which keeps deployment.

- **History rewritten, not copied:** the paths that described the project's own machines and deployment were removed from every commit, and the commits that became empty dropped. The app's commit history is kept.
- **Issues and PRs are welcome** from publication; the README invites outside PRs once their setup has been tested.
- **Both logs are published** as reviewed copies: this one and the security incident log.
- **Claude on GitHub waits** for a design of its own for a public repository.

**Why:** a pull request from a fork can run code on any self-hosted runner attached to a public repository, and old commits and logs described private setup. A new repository on GitHub-hosted runners avoids both and keeps the history.

**Not chosen:** making the original repository public (its private details would stay readable); a one-commit fresh start (loses the history); a public mirror (no development in the open).

## 2026-12-01: Accept the cross-spawn audit findings until the fix is 14 days old

**Decision:** three Windows-only advisories in `cross-spawn` 7.0.6 are on the `ACCEPTED` list in `scripts/audit.mjs`: GHSA-ghv9-86vm-4v8m (critical), GHSA-m6qr-m48x-3xhh and GHSA-w3gc-668g-rf8f (both high). They allow command or argument injection when untrusted input reaches `cross-spawn` on Windows.

- **Where:** only through ESLint, a development tool, never in the app. CI runs on Linux.
- **The fix is too new:** 7.1.0 and 7.1.1 fix them. 7.1.2, the newest when checked, came out on 2026-11-29, one of several releases within hours. The rule to take a release only once it's 14 days old guards the CI machines against a hijacked release, which counts for more than a Windows-only bug.

**Not chosen:** updating at once; leaving `audit` red, which blocks every merge.

**Revisit when:** 2026-12-13. Update the lockfile to 7.1.2 or newer and remove the three entries. Sooner if anything here runs on Windows, or the advisories are widened.

**Resolved 2026-12-07:** `cross-spawn` is at 7.1.2 and the three entries are removed. The update was taken at 8 days old, an exception to the 14-day rule made by the maintainer.

## 2026-11-26: Chord progressions: a wrong chord takes 2 points off

**Decision:** in the Chord progressions course, a wrong chord takes 2 points off instead of 3 (`PROGRESSION_WRONG_POINTS`, `src/core/progressionProgress.ts`). A right chord still earns 1, and a drill still needs 24 points plus 5 right on each new chord. The other courses keep 3 (`WRONG_POINTS`, `src/core/progress.ts`).

**Why:** each chord is scored on its own, so what decides headway is the share of chords named right. At −3, points rise only above 3 chords in 4 right, and at 4 in 5 right a drill took about 60 three-chord questions. At −2 the bar is 2 in 3 at every length, and at 4 in 5 it's about 30. Only this course has several answers a question; elsewhere the change would just make things easier.

**Not chosen:**

- **At most −3 per question,** however many chords are wrong: it lowers the bar as questions get longer, to about 63% on the 5-chord drill, the hardest.
- **Points per question,** as the other courses count: a whole question would have to be right 3 times in 4, about 91% of chords. Harder, not fairer.
- **Hearing a single chord before answering:** replay already relieves the memory part, and a chord heard alone against a home chord is what the Scale degrees exercise trains.

**Revisit when:** drills pass before the chords are really known; then go back towards 3.

## 2026-11-17: Browser tests find things by role or wording, not CSS class

**Decision:** the Playwright tests find things the way a person or a screen reader does: by role and name (`getByRole`), or by what they say. How each thing on the quiz pages is found lives in one place, `e2e/find.ts`. Playwright gives `<details>` and `<summary>` no useful role, so the settings panel is found by those elements and the word "Settings".

**What keeps its class, and why:**

- **Things shown only by their look:** the piano keyboard and its lit keys, the step bar, the answer outlined while it sounds, and the ✓ and ✗ marks. The keyboard and step bar are hidden from screen readers on purpose, because other lines say the same in words; adding ARIA to find them would announce things twice.
- **Boxes that layout tests measure:** the action bar and the result slot, which have no name a person sees.
- **The now-playing line and the announcements:** their wording changes, so nothing else tells them apart.
- **Layout measurements inside the page** (`page.evaluate`), which have no roles to use.

**Revisit if:** a thing that keeps its class gets a name or wording of its own, or the app starts showing those states to screen readers.

## 2026-11-17: An audit script with a list of accepted findings

**Decision:** CI's `audit` job runs `scripts/audit.mjs` instead of `npm audit --audit-level=high`. The script fails on any high or critical advisory except those on its `ACCEPTED` list, each with its reason and the date it was accepted. The first was a `picomatch` advisory with no fixed release (it was later withdrawn and removed from the list).

**How the script works:**

- **It reads `npm audit --json`** and takes each advisory once, by its GitHub advisory ID. Packages only affected through another add nothing of their own.
- **It fails the job** on a high or critical advisory that isn't listed, and when `npm audit` gives no report, such as when the registry doesn't answer. Advisories below high are printed but never fail it.
- **It warns** when a listed advisory no longer turns up, so the entry is removed once the fix is in.
- **Unit tests** in `scripts/audit.test.mjs` cover these cases, some by running the whole script with a stand-in `npm` that prints a made-up report.

**Why not the alternatives:**

- **Auditing only what ships** (`npm audit --omit=dev`) would hide every finding in the build and test tools, which run in CI with the job's access.
- **Forcing a version with npm `overrides`:** not possible when no fixed version exists.
- **Waiting:** `audit` is a required check, so nothing could be merged.

**Revisit when:** an accepted advisory gets a fix; the PR taking it removes the entry.

## 2026-11-16: The other exercise pages get the Scale degrees page's layout

**Decision:** Intervals, Chords and Chord progressions take the structure the Scale degrees page got the day before (below). The shared styles are scoped to `.quiz-page`.

- **What carries over:** the folded settings in one line; the level and the step in two lines between the step buttons; the instruction and the result in one place above the answers (`.result-slot`); the buttons in a bar at the bottom of the screen (`.action-bar`).
- **Room for the longest result:** the result slot keeps room for two lines on Intervals and three on the other pages on a phone, measured with each page's longest result at 320 to 430 px wide. Chord progressions with six chords at 320 px still moves after a wrong answer.
- **Buttons join the bar after an answer,** rather than waiting greyed out: these pages have three, and the bar is a row of its own, so they move nothing.
- **Interval and chord names stay one per line,** in two columns on a phone, as "Half-diminished 7th" doesn't fit a quarter-width tile. Progression numerals are short, so they're tiles, at most four in a row.
- **The step's text keeps room for two lines** on every page, so a step line that wraps mid-practice doesn't push the page down.
- **On a phone, the bar rests in the page while the settings are open,** so it doesn't cover them. On a wider screen it stays at the bottom, where the settings start open and Play would otherwise be out of sight.
- **Chord progressions still moves at a wrong answer:** the row "The progression" appears under your answer. That row is the point of the page's feedback, so it stays.

**Revisit when:** the pages have been used on phones; if the keyboard behind the bar gets in the way on Scale degrees, the bar could take one row there instead of two.

## 2026-11-16: Scale degrees tried after an answer all start in the asked note's octave

**Decision:** after an answer, tapping a degree plays its path to do from the octave of the key (do up to ti) that the asked note is in; the asked degree still plays from the note itself (`hearPlayback` in `src/core/degreeSchedule.ts`). Before, each played wherever it was nearest the asked note, so they spread up to a tritone either side of it. Exploring the key wants them in one octave, as on a keyboard. When the asked note is below do, the others move down to join it.

- **Compare is unchanged:** it still plays the choice where it's nearest the note heard, so a near miss sounds as close as it is.
- **The asked note and new-degree introductions are unchanged:** they stay in the G3–F♯4 window, so a question's height doesn't give its degree away.
- A test checks every key, group, register and asked degree: each degree tried starts in the asked note's octave and stays within the piano's samples.

**Revisit when:** Compare should use the same octave too.

## 2026-11-15: The Scale degrees page is laid out to fit a phone screen

**Decision:** the Scale degrees page gets a tidier layout of the same parts, so a whole question fits a phone screen and the buttons stay put. Before, at 390×844 px after an answer, the keyboard started below the screen, and the helper buttons appeared above the answers and pushed them down.

- **Answers are tiles** (`src/ui/DegreeTiles.tsx`): the number over the syllable, at most four in a row, with rows evened out (`answerColumns` in `src/ui/answerLayout.ts`).
- **One place for what to do and how it went** (`.result-slot`), above the answers, with room for three lines on a phone, so nothing moves. A test checks that.
- **Every button in one bar at the bottom** (`.action-bar`, `position: sticky`). Hear the note, Path to do and Compare are always shown, greyed out until they apply, under Play or Replay question and, after an answer, Next question.
- **How it was chosen:** three alternatives were mocked up (answers as rungs spaced by pitch; answers on a clock face, one hour per semitone, which was built and tried) next to this one. The smallest change won. The clock's code isn't kept.
- **Known limit:** on a small phone (320×700 px) with all twelve Chromatic answers, the keyboard is under the bar until scrolled.

## 2026-11-15: Chord progressions: a louder bass and a slower start

**Decision:** two changes make the Chord progressions page's cues clearer without changing what's learnt. Part of why it felt harder than the other exercises is the skill itself: a question has several answers (at 80% a chord, a 3-chord question is fully right about 64% of the time), a sequence must be held in memory, and bass and chord quality are heard at once.

- **The bass is struck harder** than the three notes above it (`BASS_VELOCITY` 0.75 against `CHORD_VELOCITY` 0.45, `src/core/progressionSchedule.ts`). Low on the piano at equal strength, the upper notes covered it. A test checks it in every playback.
- **Three speeds** (`SPEED_SPACING`): a chord every 1.1 s (slow), 0.95 s (medium) or 0.8 s (fast). Each course step starts slow and speeds up through its drills; introductions play slow, free practice medium. A speed setting was built and tried, and removed.

**Revisit when:** the speeds or the bass prove wrong by ear; the numbers are first guesses.

## 2026-11-14: Chord progressions in minor keys, for pop and rock songwriters

**Decision:** minor keys for the Chord progressions page, aimed at what's most practical for a pop, rock or indie songwriter. Several choices changed after a review of the plan with a teaching brief.

- **The minor chords** (`MINOR_NUMERALS`, `src/core/progressions.ts`): i, ♭III, iv, v, V, ♭VI, ♭VII, labelled with flats measured from the major scale, as pop and rock writing does. Both v and V, as "is that E or Em?" is a real question when working a song out; ii° and vii° left out as rare there. Chord names are spelled for the minor key (C♯ minor, not D♭).
- **Minor rules** (`MOVES.minor`) built so i–♭VI–♭VII–i, i–♭VI–♭III–♭VII, i–♭III–♭VI–V, i–♭VII–♭VI–V and i–iv–v/V all happen. Every chord that can go to V can go to v, or the bass after ♭VI would give V away.
- **No answer forced by the chords around it, in both keys:** `askable` drops progressions that pass a spot with only one way on, and the generator asks only those. Free practice greys out choices of chords and lengths where that would happen.
- **Answers can be changed before the last:** the latest chord named has a ⌫ to remove it, as Backspace does. Naming the last chord answers.
- **The numerals' table is checked against Tonal:** a test compares every chord's notes with Tonal's `Key.majorKey` and `Key.minorKey` in all 12 keys.
- **After an answer, one thing at a time:** after a wrong answer, a row "The progression" sits under "Your answer", chord for chord, the missed ones marked. Tapping a tile plays that chord; Your answer and Replay play the whole progressions.
- **The course:** a second level, Minor, after Major: i, ♭VI, ♭VII; ♭III; iv; v; V. **Stats** are kept apart per key (♭VI in minor and vi in major are different skills).
- **Spoken names:** screen readers read "v" and "V" alike, so each numeral's accessible name says it ("v, minor five").

**Revisit when:** the course's structure as a whole is settled, the relative major proves confusing by ear, or v against V makes the last step drag.

## 2026-11-14: Chord progressions: name each chord by its numeral, from rules, with a course

**Decision:** a Chord progressions page (`#/progressions`), after a look at aural-skills teaching and research and a review of the plan with a teaching brief.

- **Each chord named in turn by its Roman numeral** (`src/core/progressions.ts`), not the whole progression picked from a list: with root-position triads in one key, the numeral is the scale degree in the bass, which the teaching sources (Chenette, _Music Theory Online_ 27.2, 2021) put first. The page says "Listen to the bass: it's the chord's root". The progression starts on I, given.
- **Chords generated from rules** (`MOVES`): the phrase model (tonic → predominant → dominant → tonic) plus common pop moves, so every chord has at least two to go to. **A chord can be struck again, never three times in a row:** without repeats, answers could often be worked out from their neighbours. A progression can end on any chord, so the last never answers itself. Chord notes come from Tonal's `Key.majorKey(…).triads`; its `Progression.fromRomanNumerals` ignores case ("vi" gives a major chord), checked with tonal 6.5.1.
- **Free practice** greys out choices where a place in the progression would always have the same chord, so its answer would be known without listening.
- **Sound** (`src/core/progressionSchedule.ts`): the bass is the root on whichever side of the tonic's bass it's nearest, so it moves within a 6th; the upper notes move as little as they can (`src/core/voicing.ts`), within a window that keeps long progressions inside the samples. vii° doubles its 3rd, not the leading note.
- **The course** (`src/core/progressionProgress.ts`): I, IV and V (one of each function), then ii, vi, iii, vii°. Starting with I and V alone gave I–V–I–V every time. Each chord named counts, with 24 points to move on, as a question has several answers. Each step's new chord is introduced next to its look-alike in a short phrase.

**Revisit when:** 7th chords are added, or the tempo or the 24 points feel wrong in use.

## 2026-11-14: Chords: name a chord's quality, with a course like the others

**Decision:** a Chords page (`#/chords`). Several choices changed after a review of the plan from a teaching point of view.

- **Groups** (`GROUP_QUALITIES`, `src/core/chords.ts`), from Tonal's chord types: **Triads** and **Sevenths**, and behind **More ▾** **Suspended**, **Added 6ths** and **More 7ths** (free practice only). Every group's chords have the same number of notes (a test checks it), or broken chords could be told apart by counting. The ♯5 sevenths aren't called "augmented 7th", which books and Tonal give to either.
- **Suspended chords only in root position** (`ROOT_POSITION_ONLY`): turned over, one is the other from another root (Csus2 from G is Gsus4), so an inversion would have two right answers. A test checks no other two qualities of a group sound alike in any inversion.
- **Together or broken,** and **inversions chosen one by one.** Octaves 3 and 4 only: lower, chords sound muddy.
- **Placement before quality:** whether a chord sits an octave lower, to stay under C6, is decided for every quality being asked at that root and inversion before the quality is picked (`placement`), so the octave can't give the answer away.
- **Spelling from the root, doubles included:** F♯ augmented is F♯ A♯ C𝄪, so the names show which chord member changed.
- **The course** (`src/core/chordProgress.ts`): Triads (major and minor, then diminished, then augmented), then Sevenths (dominant 7th and minor 7th, the commonest, then major 7th, half-diminished, diminished 7th). Dominant 7th first follows published sources: Kostka and Payne's _Tonal Harmony_ teaches V7 first; the Royal Conservatory's ear-training exams ask it before the major and minor 7th. Each new chord is introduced after the one a note away, with the change named: "the 5th falls a semitone".
- **Stats per quality, apart for together and broken;** its own save, `ear-trainer:chords`.

**Revisit when:** a More group is wanted in the course, or the last Sevenths step drags.

## 2026-11-14: Progressive practice for scale degrees, as for intervals

**Decision:** the Scale degrees page gets a progressive course, built like the interval course and opening on a first visit.

- **Levels Major, Minor, Chromatic** (`DEGREE_LEVELS`, `src/core/degreeProgress.ts`), five steps each, each level starting at step 1.
- **Ladders, Kodály-inspired** (`DEGREE_LADDERS`): the tonic chord first, then the rest of the pentatonic, then the two semitone neighbours. Major: do mi so, then la, re, fa, ti.
- **Four drills a step, by octave** (`DEGREE_DRILLS`): the middle octave, then low, then high, then both key and octave changing. Octaves left to the end came too late in the interval course.
- **The octave moves the note, not the chords** (`REGISTERS`, `REGISTER_SHIFT`): every note of a drill sounds in one octave-wide window whatever the key, so height can't give a degree away (tested). The chords stay in the middle, or their bass would fall below the lowest sample.
- **Moving on and weighting as for intervals:** `progress.ts`'s points and `weighting.ts` are reused, not copied.
- **Each new degree is introduced:** the chords, the new degree and its path to do. A neighbour figure (so–la–so) was tried first and dropped: it never came home.

**Revisit when:** drills drag in the low octave, or the course feels too long.

## 2026-11-14: Scale degrees in every scale group, not just major

**Decision:** the Scale degrees page asks the interval page's scale groups, except Locrian. The answers are the group's own notes, from Tonal's scale intervals.

- **Names are do-based:** do is always the tonic; lowered notes are ♭2 ra, ♭3 me, ♭5 se, ♭6 le, ♭7 te, and raised ♯4 fi.
- **Chords that set home** (`PROGRESSIONS` in `degreeSchedule.ts`): each mode shares its notes with a major key, so chords from its notes alone can point to the wrong home. The minor groups use i–iv–V7–i, whose leading note fixes the tonic. The modes use the chords that give them their colour, from Open Music Theory's modal schemas, over do held in the bass: Mixolydian I–♭VII–IV–I, Dorian i–IV–i, Lydian I–II–I, Phrygian i–♭II–♭vii–i. The Aeolian cadence (i–♭VI–♭VII–i) was dropped for Minor: it can make the relative major sound like home. Lydian is the group most at risk of a wrong home; I–II–V–I is the fallback.
- **Chord notes from Tonal,** and voicing by rule: each chord's upper notes go where they move least.
- **Locrian is left out:** its tonic chord is diminished, and no source gave a short pattern that makes it sound like home.
- **Key names:** each tonic takes whichever name needs the fewest double sharps or flats, then the fewest accidentals (`keyTonic`), so C♯, G♯ and E♭ minor appear as sheet music has them.
- **Paths to do** go through the group's own notes. The tritone goes the way it's spelled: ♯4 fi up through so, ♭5 se down through fa, as altered notes lean the way they were altered.
- **Stats per pitch,** one row per piano key above the tonic, whatever group asked it.

**Revisit when:** a mode is heard in the wrong key in practice.

## 2026-11-13: Scale degrees: cadence, resolution and a keyboard

**Decision:** functional ear training is its own page, "Scale degrees" (`#/degrees`). Each question plays I–IV–V7–I, then one note, and you name its degree.

- **Answers named "1 do" … "7 ti":** the number matches chord names, and the movable-do syllable is singable.
- **The cadence before every question,** with a setting for "only in a new key". **Replay question** always plays chords and note, so the key can be heard again. Without a cadence each time, you start comparing a note with the last one (an interval) instead of with the key.
- **A new key every question by default,** so a remembered pitch can't give the answer.
- **Every question note in one octave, G3 to F♯4, whatever the key,** so how high a note sounds says nothing about its degree; a test checks it. Two earlier versions still let the extremes give answers away.
- **A path to do after a right answer:** re, mi and fa step down to do; so, la and ti step up to the do above. It's called a path to sing, not "how the note resolves": how a note moves depends on the music around it.
- **A keyboard that lights each step,** always the same keys and size, so its range can't give the key away. The path is also in the result's words, for screen readers.
- **The comparison plays the chosen degree where it's nearest the note heard,** then both paths, ending on the right answer.
- **The keyboard lights in step with the sound** through Tone.js's `getDraw()`, so `core` still only produces note events with times.

## 2026-11-12: A mistake costs 3 points, not 4

**Decision:** a wrong answer takes 3 points away in progressive practice, not 4 (`WRONG_POINTS` in `src/core/progress.ts`): 1 for a right answer, never below 0, 12 to move on.

**Why:** at −4, only more than 4 in 5 right made headway, and a step with a hard new interval sat right at that edge. Simulated, median answers per drill:

| Right     | −4  | −3  |
| --------- | --- | --- |
| 9 in 10   | 17  | 16  |
| 85 in 100 | 23  | 20  |
| 4 in 5    | 35  | 29  |
| 3 in 4    | 58  | 43  |
| 6 in 10   | 557 | 392 |

It barely matters to someone who knows the step, shortens a struggling one by a sixth to a quarter, and still holds back guessing.

**Revisit if:** steps still drag at about 80% right (−2 would be next), or lucky runs move people on before they know a step.

## 2026-11-12: The new interval stays a third of a step's questions

**Decision:** in progressive practice the step's new interval gets at least double the others' weight, and on a step with more than 5 intervals enough to be a third of the questions when none has recent mistakes (`NEWEST_SHARE` in `src/core/progress.ts`, `newestBoost` in `src/core/quiz.ts`).

**Why:** at a fixed double, the new interval's share fell as steps grew, to 2 in 13 at Chromatic's top step, and drills spent most of their answers waiting for its 5 right answers. Simulated, a third roughly halved a drill on the biggest step. More than a third leaves too little room for the intervals it's learnt next to.

**Checked later:** the third is the newest's share of the weight. As the interval just asked doesn't come straight back, its share of the questions is a little lower on a big step, about 0.31 with 12 intervals. That was kept: it's still far more than a fixed double. The same holds for degrees and chords, which share `newestBoost`.

**Revisit if:** big steps still feel slow, or the others slip because they come up too rarely.

## 2026-11-12: Progressive practice levels up through directions, with octave drills in every step

**Decision:** the interval course has 9 levels: Major, Minor and Chromatic, each ascending, then descending, then both mixed (`courseFor`, `nextLevel` in `src/core/progress.ts`).

- **Fewer groups:** Mixolydian, Dorian and Harmonic minor left the course, but can still be picked by hand.
- **Where a level starts:** at the longest start of its ladder with at most one interval you don't know (`startingStep`), counting only groups you've mastered on their own (`masteredGroups`). Lumping Major's and Minor's together would have started Chromatic with the major and minor 3rds, 6ths and 7ths all new at once. From Major's, the minor 3rd comes in next to the major one, and each pair a step at a time. Descending starts at step 1, as going down is a new skill.
- **Octave drills in every step** (`DRILLS`): each step is drilled in the middle octave with the root changing every 5 questions, then the low and high octaves with a new root every question, then root and octave both changing. An interval sounds different in each register, so each new one is drilled in each before they're mixed. Octave stages at the end of each level came too late.
- **Points to move up** (`TO_MOVE_UP`, `RIGHT_POINTS`, `WRONG_POINTS`, `scored`): each drill starts at 0; a right answer adds 1, a wrong one takes points away (3 since 2026-11-12, above), never below 0, and 12 moves on. A window of recent answers ("11 of the last 12") was tried first: a mistake took 12 answers to drop out, and right answers pushing out older right ones left the count sitting still. Points move with every answer, and hold back guessing better.
- **The new interval's 5 right answers, in every drill** (`NEWEST_ANSWERS`): a wrong answer doesn't count, so you hear it right 5 times in each octave.
- **The step line counts both up:** "Step 3 of 6 · 7 of 12 points · Major 3rds: 2 of 5", rather than "3 more to move up", which looked stuck when a right answer on another interval changed nothing.
- **Choosing an octave by hand leaves Progressive,** keeping the progress, as each drill sets its own octave.
- **The progress bar folds around the step:** passed steps are dots on the left, the current one open as its four drills, later ones dots on the right.
- **‹ and › move a drill at a time, and between levels.**

**Revisit when:** the course feels too long or too short, moving up feels too easy or too hard, or other groups should come back into it.

## 2026-11-11: Codex's review rules are copied into `AGENTS.md`

**Decision:** `AGENTS.md` holds its own copy of the rules a reviewer checks, under `## Code Review Rules`, plus music-teaching and UX rules, rather than pointing to `CLAUDE.md`. `CLAUDE.md` says to keep the two in step.

**Why:** Codex's docs say it reads `## Code Review Rules` from `AGENTS.md`, and don't say it follows references to other files (checked 2026-11-11). The cost is two places to update. Codex flags only P0 and P1 issues on GitHub, so the rules ask it to report breaches as P1. Teaching and UX problems often aren't visible in a diff, so plans also get a review from those points of view before building.

**Revisit when:** Codex's docs say it follows file references.

## 2026-11-09: Ask the intervals you get wrong more often

**Decision:** the next question is a weighted draw (`src/core/weighting.ts`).

- **Weights:** each interval weighs 1, plus 1 for each mistake among its last 10 answers in that direction, up to 4. An interval picked by mistake for another adds half (`CONFUSED_WEIGHT`), so answering the 5th for the 4th makes both come up more.
- **Repeats only where they help:** the interval just asked doesn't come straight back unless it needs practice; then it stays in the draw at half its weight (`REPEAT_WEIGHT`). That keeps the variety and gives repeats to the intervals you struggle with.
- **The weights aren't the odds,** because of the repeat rule. `quiz.weighting.test.ts` works the odds out in its comments and checks them over thousands of seeded questions.
- **Invisible and remembered:** nothing on screen shows the weighting. The last 10 answers per interval and direction are saved; "Reset stats" clears them.

**Revisit when:** practice feels too repetitive or not focused enough. `MAX_WEIGHT`, `CONFUSED_WEIGHT` and `REPEAT_WEIGHT` are the knobs.

## 2026-11-09: `npm ci` in CI and CD skips its own audit request

**Decision:** every `npm ci` in the workflows runs with `--no-audit --no-fund`. The metrics script sends its GitHub API requests at most five at a time.

- **Why:** at the end of an install, `npm ci` sends the package list to npm's audit service, which sometimes took 40 s or more to answer, in whichever jobs happened to hit it. That's the likely cause of slow installs, not a proven one.
- **Nothing is lost:** CI's `audit` job checks advisories on every PR and every push to `main`. The request inside `npm ci` only repeated it, and never failed a job. `--no-fund` only drops the funding message.
- **Five at a time:** GitHub asks API clients not to send many requests at once.

**Revisit when:** `npm ci` in CI is still sometimes slow with the audit skipped.

## 2026-11-09: CI's e2e job builds its own copy, and runs its tests fully in parallel

**Decision:** the `e2e` job runs `npm run build` itself and starts with the other jobs, instead of waiting for `build` and downloading its output. `build` stays a required check. Playwright runs with `fullyParallel: true`.

- **Why the wait went:** nothing deploys CI's `dist/`; CD builds the image from the `Dockerfile` on its own. Building in `e2e` takes seconds, against waiting for `build` plus an artifact upload and download.
- **Why not more jobs:** each job spends 15–20 s on start-up, checkout and `npm ci` before doing anything, so splitting further would add more than it saves.
- **Fully parallel tests:** Playwright ran each file on one worker, so the biggest file ran alone at the end. Spread over the workers, the suite took less than half the time, and 270 runs all passed. Each test has its own browser context and storage, so tests share nothing.

**Revisit if:** CI's `dist/` is ever deployed or published, or an e2e test turns flaky: one that depends on another's state would show up that way.

## 2026-11-09: Practising only some of a group's intervals

**Decision:** each of the group's intervals is a chip that can be turned off, to drill the ones you mix up. The quiz keeps them as `chosen` in `src/core/quiz.ts`; null means the whole group.

- **At least two stay on:** with one there's no question.
- **Switching groups keeps what it can:** chosen intervals the new group also has stay on; with fewer than two left, the new group is asked whole.
- **Two can repeat:** questions normally never ask the same interval twice in a row; with only two on, that would make them take turns, answerable without listening.
- **Short names on the chips** (M2, P4, TT), so 12 fit on a phone; screen readers get the full names. They're checkboxes, as each is on or off.

**Revisit if:** intervals outside the group are wanted; Chromatic with some turned off covers that today.

## 2026-11-09: The test copy of the site installs apart, with an amber icon

**Decision:** on the maintainer's test copy of the site, the page uses its own web app manifest (`public/manifest-staging.json`: "Great Ear (staging)", short name "GE Staging"), an amber version of the icon, and "Staging · " before every tab title, so an installed test copy is told apart from the real one.

- **Switched when the page runs, not at build time:** both run the same image, so what was tested is what's released. The page reads `/release.json`, and `src/ui/branding.ts` points the manifest, icons and Home Screen title at the staging ones when it says `"environment": "staging"`. Anything else, the dev server included, looks like production.
- **The manifest link is added by the page, not swapped:** iOS takes the app's name from the first manifest Safari loaded, so swapping the link after load installed the test copy with the amber icon but the real name. `index.html` has no manifest link; `applyBranding` adds it once the environment is known.
- **The same icon, recoloured:** `public/icon-staging.svg` is `icon.svg` on amber; `scripts/make-icons.mjs` renders both sets.

**Revisit when:** there's another environment, which would get its own branding the same way.

## 2026-11-09: The app is called Great Ear

**Decision:** the app's name is **Great Ear** everywhere a person sees it, replacing "Ear Trainer", a description rather than a name. It came before the first release that can be installed, so nobody installs one name and sees it change soon after.

- **Deliberately unchanged:** the address, `ear.marsal.io`, and the browser storage keys (`ear-trainer:intervals` and the others), so nobody's saved stats and settings are lost.
- **History stays as written:** older entries here keep "Ear Trainer", the name at the time.

## 2026-11-09: Installable, with a web app manifest and icons

**Decision:** `public/manifest.json` makes the app installable: Chrome's "Install app" and iOS's "Add to Home Screen" open it as an app of its own (`"display": "standalone"`).

- **Why:** on iPhones and iPads, Safari deletes a site's `localStorage` (the saved stats) after seven days of Safari use without visiting the site. WebKit says Home Screen web apps have their own counter and doesn't expect their data to be deleted (<https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/>, 2020). That's stated intent, not a guarantee.
- **A fresh start when installed on iPhones:** iOS gives a Home Screen web app its own storage, apart from Safari's, so stats don't carry over. The "How is this built?" page says so, so an empty table doesn't look like a bug.
- **The icon:** two beamed notes rising, white on teal, drawn in `public/icon.svg`. `scripts/make-icons.mjs` renders the PNGs with Playwright's Chromium, including a maskable one and the `apple-touch-icon` iOS uses. Rerun it after changing the SVG.
- **`manifest.json`, not `.webmanifest`:** nginx's built-in file types don't know `.webmanifest`.
- **An install tip on the start page** (`src/ui/InstallTip.tsx`): an Install button where Chrome offers one, and on iPhones how to do it through the Share menu. Hidden once installed or dismissed.

**Revisit when:** a service worker is added (offline use), or testing shows saved data still being cleared after installing.

## 2026-11-09: "What's new" is built from merged PR titles, with old history limited

**Decision:** the "What's new" page (`#/changes`) lists each release's changes, newest first, from the titles of the PRs merged into `main`, which CD's metrics job collects into `/metrics.json`. New features and fixes show by default; "Show all changes" adds docs, dependency updates and work behind the scenes.

- **Automatic, not hand-written:** PR titles already describe each change in plain words, so a hand-kept list would be extra work per release.
- **Named after the running release:** the page reads `/release.json` and names the newest group after the version running, or "Not released yet" on the test copy.
- **What's public is limited at build time,** in `src/core/changelog.ts` (unit-tested), so the site never receives the rest:
  - **Early releases,** whose titles weren't written to be public: only new features, plus the user-facing fixes named in `EARLY_FIXES_SHOWN`. That history never changes, so a fixed list is reliable.
  - **Everything after,** whose titles follow the rule in `CLAUDE.md` (PR titles are public, with no infrastructure details), is listed.
  - **A word filter** (`INTERNAL`) drops any title that slips through, as a backstop.

**Revisit when:** titles need richer, hand-written notes.

## 2026-11-09: Settings and stats saved in the browser, on each device

**Decision:** each exercise remembers its settings and stats between visits in the browser's `localStorage` (the interval quiz under `ear-trainer:intervals`).

- **Never trusted as it comes:** `fromSaved` checks every value. A save from another version, or one that isn't valid, is ignored; an unknown setting takes its default and the rest are kept; impossible counts aren't counted. `version` changes if the shape does.
- **Storage may not work:** private browsing or a full disk can refuse it. `src/ui/storage.ts` catches that, and the app simply doesn't remember.
- **No server, no accounts:** each person's data stays on their device and is never sent anywhere, so there's nothing to collect or protect. The price: phone and computer keep separate stats.
- **Safari clears it after about a week away,** as the "How is this built?" page says.

**Revisit when:** stats should follow a person across devices, which needs a server and accounts.

## 2026-11-09: Harmonic intervals: a Sound setting, both notes for 1.5 seconds

**Decision:** a **Sound** control, `Melodic | Harmonic`, above Direction. Harmonic plays both notes together.

- **Its own setting, not a fourth Direction:** notes played together don't go up or down, so Direction hides while Harmonic is on.
- **1.5 seconds, a little softer:** both notes sound for 1.5 s (a melodic note 0.9 s), so there's time to hear the interval as one sound, each struck at velocity 0.7 so the pair isn't louder than one note.
- **Counted apart:** the stats have a third column, `harmonic`, next to ascending and descending (`WAYS` in `src/core/intervals.ts`).

**Revisit when:** mixing melodic and harmonic questions is wanted.

## 2026-11-09: Security headers from the app's web server

**Decision:** prompted by a Mozilla HTTP Observatory scan (45/100, C−), every response from the app's nginx carries these headers, kept in `src/securityHeaders.ts` and written out in each `location` of `docker/nginx.conf`:

| Header                       | Value                                                                                                                                     | Why                                                                        |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `Content-Security-Policy`    | `'self'` for scripts, styles, images, sound, data and workers; `blob:` for workers too; `'none'` for plugins, `<base>`, forms and framing | the browser loads nothing from elsewhere, and runs no injected inline code |
| `X-Frame-Options`            | `DENY`                                                                                                                                    | the same as `frame-ancestors 'none'`, for older browsers: no clickjacking  |
| `X-Content-Type-Options`     | `nosniff`                                                                                                                                 | the browser doesn't guess file types                                       |
| `Cross-Origin-Opener-Policy` | `same-origin`                                                                                                                             | pages this one opens, or that open it, can't reach into it                 |
| `Permissions-Policy`         | `camera=(), microphone=(), geolocation=()`                                                                                                | features the app never uses, switched off                                  |

- **Why `worker-src blob:`:** Tone.js runs its timing clock in a Web Worker made from a `blob:` URL.
- **No `'unsafe-inline'`:** the built page has no inline scripts or styles. The Vite dev server uses one for hot reloading, so it doesn't send the headers; `vite preview` does.
- **Tested under the real policy:** `vite preview` sends the same headers (`vite.config.ts`), so every e2e test runs under them; `e2e/security.spec.ts` walks through the app, sound included, and fails on any violation the browser reports; `src/securityHeaders.test.ts` checks every nginx location sends exactly these headers.
- **Written out per location:** nginx drops server-level headers in a location that adds its own (`Cache-Control`). The unit test keeps the copies identical.
- **HSTS** (telling browsers to use HTTPS only) comes from the hosting in front of the app, not from nginx.
- **Result:** the [Mozilla HTTP Observatory](https://developer.mozilla.org/en-US/observatory/analyze?host=ear.marsal.io) rated `ear.marsal.io` **A+, 125/100** on 2026-11-09, up from C− the same morning.

**Revisit when:** the app loads anything from another origin, adds a service worker, or uses Tone.js effects that load audio worklets (those need `script-src blob:`).

## 2026-11-09: Intervals from a root the app picks, in groups named after scales

**Decision:** the interval quiz has no key. The app picks the root note, and you choose a **group of intervals**, named after the scale they come from.

- **The groups:** Major and Minor as segments; under "More ▾" Chromatic, the modes, harmonic and melodic minor, the pentatonic scales and the blues scale. Each group is Tonal's list of the scale's intervals (`Scale.get(name).intervals`), matched by size in semitones, so the diminished 5th and augmented 4th are both the Tritone. A new group is one line in `SCALE_INFO`.
- **The root:** one of the 12 notes, spelled plainly; "Root changes" works like "Octave changes". A new root is never named before the answer, as that would give part of it away.
- **Spelling:** with no key, a top note gets the simpler name where strict theory gives a double flat or sharp, E♯, B♯, F♭ or C♭. Strict spelling is still there and tested (`plain = true` turns it off).
- **Why:** recognising an interval is about its size, not a key. Choosing a key added settings and spelling rules without helping that.

**Revisit when:** an exercise needs a key again.

## 2026-11-09: "In numbers" is worked out by CD on every merge

**Decision:** the "In numbers" card on "How is this built?" reads `/metrics.json`, which `scripts/metrics.mjs` writes in a `metrics` job in `cd.yml` before the image is built. So the numbers are as of the build shown in the header.

- **Why not in the browser:** counting needs the git history, the test tools and GitHub's API, and a token must never be in the page.
- **A job of its own, read-only:** the script runs npm tools and everything they load, so the job gets read access only. The job that publishes the image only receives the JSON.
- **The token never reaches the tools:** the script deletes `GITHUB_TOKEN` and `GH_TOKEN` from its environment straight after reading them (`docs/security-incidents.md`, 2026-11-09).
- **Never blocks a release:** each number is worked out on its own, and one that fails is left out; the card then explains where the numbers come from.
- **What's counted:** commits and release tags from git; merged PRs, issues where a person wrote `@claude`, required checks and CI and CD times from GitHub's API; unit tests, coverage of `src/core/`, browser tests and app size from the tools; sample size, lines of TypeScript, runtime libraries, decisions and security incidents from the files.

**Revisit when:** a number stops meaning what its label says.

## 2026-11-09: "How is this built?" explains the approach, not the infrastructure

**Decision:** a public page, `#/about` (`src/ui/About.tsx`), explains the project's two goals (the ear-training app, and learning to build software with an AI agent) in folding cards, with a picture of the delivery loop.

- **General terms only:** it names tools and practices, but no host names, servers, network layout, or how deploys reach the server. Those details would help an attacker more than a reader.
- **Only true claims:** every statement matches how the project works when it's written. A rule in `CLAUDE.md` asks for the page to be updated in the same PR as any change to how the app is built, tested, deployed or secured.
- **The picture is inline SVG** in the page's colour tokens, so it follows light and dark mode and has a text description for screen readers.

## 2026-11-08: The dev server answers to `.local` names

**Decision:** `vite.config.ts` sets `allowedHosts: [".local"]` for the dev server and `vite preview`, so a development machine can be opened by its mDNS name instead of an IP address that can change.

**Why:** Vite answers only to `localhost`, IP addresses and the names in `allowedHosts`. That guards against DNS rebinding: a website points a name it controls at your machine, so your browser lets its page read from the dev server. `.local` names are resolved on the local network and can't be registered on the internet, so allowing them doesn't reopen that hole. Other names come from `.env.local` (2026-12-01, above).

## 2026-11-08: The app shows its version, read from the container at start

**Decision:** next to the app's name, the header shows which build is running: "v0.5.0 · built 8 Nov 2026" on the live site, "Staging · built … · e61a10e" on the test copy, "Development build" on the dev server.

- **The build date and commit** are written into `/version.json` when the image is built (the `Dockerfile`).
- **The version number can't be in the image:** each image is built once, and a release only adds a `vX.Y.Z` tag to it, so the live site runs exactly what was tested. The deployment starts the container with `APP_RELEASE` and `APP_ENVIRONMENT` set.
- **The container's filesystem is read-only,** so the nginx image's entrypoint fills in `release.json.template` into `/tmp`, and nginx serves just that file as `/release.json`, never cached. If that fails, only `/release.json` is missing.
- **The app** reads both files once, at start, and keeps only values of the expected shape (`src/ui/buildInfo.ts`).

**Why not build an image per release with the version in it:** the live site would no longer run the exact image that was tested.

## 2026-11-08: The look follows Material Design 3, with neutral details

**Decision:** the app's look is one of three directions mocked up on a design canvas. It takes Material Design 3's (M3) structure and leaves out its most Google-looking details, so it looks at home on an iPhone as well as on Android.

- **From M3:** colours named by role (`--primary`, `--primary-container`, …) in `src/ui/App.css`, one set for light mode and one for dark, following the system setting; tonal surfaces, rounded tiles and cards, filled and tonal buttons.
- **Neutral:** the system font rather than Roboto everywhere; flat surfaces without shadows; a quiet tint when a button is pressed instead of M3's ripple; the browser's own `<select>` menus, so a phone shows its native picker.
- **On a phone:** `viewport-fit=cover` with `env(safe-area-inset-*)` padding keeps the page clear of the notch and home bar, and tap targets are at least 44 px.
- **Hand-written CSS, no component library:** the app has only a few kinds of element, and a library would be a new dependency. Google's `@material/web` was understood to be in maintenance mode, and MUI implements the older Material 2 look.

**Revisit when:** the app grows enough kinds of component that a library would save work.

## 2026-11-08: After an answer, the answers play their interval, and playback no longer waits

**Decision:**

- **Hearing the alternatives:** once a question is answered, its answer buttons play their interval from the same root, in the same direction. That doesn't count as an answer. The ✓ and ✗ marks are hidden from screen readers, which get the result in words.
- **Just that interval,** not the question followed by it.
- **No waiting:** Play, Replay, Next and the answers interrupt whatever is sounding, instead of being disabled until it ends. `play()` stops the earlier playback first, so sounds can't layer.

## 2026-11-08: Leaving the quiz stops the sound, with a new sampler for each playback

**Decision:**

- **One sampler per playback:** the piano samples are downloaded and decoded once, into a `Tone.ToneAudioBuffers`. Each `play()` makes a new `Tone.Sampler` over those buffers, so nothing is fetched or decoded again.
- **Stopping:** `stop()` fades that sampler to silence over 50 ms (no click), then disposes of it, silencing the note sounding and any still waiting to start.
- **Leaving the quiz** calls `stopPiano()`, which never loads the piano. An `AbortSignal` keeps a Play still waiting for the piano from sounding on the next page.

**Why not `sampler.releaseAll()`:** in Tone.js 15.1.22, `triggerAttackRelease()` schedules the release straight away, which removes the note from the sampler's list of active notes, so `releaseAll()` has nothing to stop. Scheduling on Tone's `Transport` would also work, but makes the whole app share one clock.

**Revisit when:** Tone.js can cancel notes it has already scheduled, or an exercise needs the `Transport`.

## 2026-11-08: The key and octave can change by themselves, and the settings fold away

**Superseded in part (2026-11-09):** the quiz no longer has a key; see "Intervals from a root the app picks, in groups named after scales". The octave parts still hold.

**Decision:**

- **"Octave changes"** (and then "Key changes"): never, every question, or every 5, 10 or 20 questions. A count rather than a probability is predictable, and easy to understand and test. Picking an octave yourself starts the count again.
- **The settings fold** (an HTML `<details>` element): open on screens at least 40rem wide, folded on narrower ones with a one-line summary, so Play isn't pushed below the first screen.

**Why:** changing the pitch regularly stops questions being recognisable by their notes, without changing it by hand.

## 2026-11-08: Minor keys use natural minor

**Superseded (2026-11-09):** the quiz no longer has keys; the interval groups replaced them.

**Decision:** minor meant natural minor, adding the three intervals major didn't have (m3, m6, m7); harmonic minor would only have brought back the major 7th. Minor tonics were spelled as sheet music does: C♯ and G♯ minor, not D♭ minor (a double flat) or A♭ minor (seven flats).

## 2026-11-08: Intervals in any key, from octave 2 to 4, with samples from C2 to C6

**Superseded in part (2026-11-09):** the root replaced the key; see "Intervals from a root the app picks, in groups named after scales".

**Decision:**

- **Note events carry a MIDI number** (`midi`, middle C = 60) next to the spelled name, and `src/audio/piano.ts` plays the number. The audio layer then never parses spellings like E♯5, and tests can check exact pitches.
- **Seventeen Salamander samples,** C2 to C6, one every minor third, about 1.3 MB, all loaded on the first Play. No note is repitched by more than 1.5 semitones; stretching a sample much further sounds artificial. Loading per octave would mean a wait mid-session.
- **Octaves 2 to 4:** intervals sound different, and are harder to hear, low down.

**Why vary the starting note:** with every question on C4, the top notes were always the same seven pitches, recognisable by their sound rather than the interval.

**Revisit when:** the sample set grows much further (load per range instead).

## 2026-11-08: Pages are picked by the URL fragment, without a router library

**Decision:** the part of the URL after `#` (the fragment) picks the page: `#/` is the start page, `#/intervals` the interval quiz. `src/ui/route.ts` reads it, and `App.tsx` follows changes through the browser's `hashchange` event. An unknown fragment shows the start page. Tone.js is fetched in the background when the app starts.

**Why:**

- **The fragment, not paths like `/intervals`:** browsers never send the fragment to the server, so every page is the same `index.html` and the web server needs no fallback rule. The back button and bookmarks still work.
- **No library:** a few pages need a few lines of code; a router library is another dependency to review and update.
- **Fetching Tone.js early:** when Play is pressed it's already loaded, so the click reaches `Tone.start()` at once, which Safari on iPhone needs.

**Revisit when:** there are enough pages, or pages with parameters, that matching fragments by hand gets awkward.

## 2026-11-08: Descending intervals are counted apart

**Decision:** a direction switch picks Ascending, Descending or Both (each half the time). The interval just asked is never asked next, in either direction, as that's easy to guess. The stats count each interval separately per direction: hearing an interval go down is usually harder, and one combined number would hide that.

## 2026-11-08: Sound comes from Tone.js and bundled Salamander piano samples

**Decision:** `tone` is a runtime dependency, pinned exactly; `src/audio/piano.ts` plays the note events from `src/core/` with a `Tone.Sampler`. The Salamander Grand Piano samples by Alexander Holm (CC BY 3.0) are committed in `src/audio/samples/piano/`, with their source commit and SHA-256 in its `README.md`. The app's footer credits the author.

**Why:**

- **Tone.js, not the raw Web Audio API:** `Tone.Sampler` loads samples, repitches notes between them and schedules accurately; by hand that's a lot of code to get right.
- **The `latest` tag, not `next`:** checked with 15.1.22, the 15.5.x versions were preview builds under `next`, published on almost every commit. If Dependabot proposes one, ignore it.
- **Bundled, not loaded from another site:** the app doesn't depend on someone else's server and can work offline later. CC BY allows redistributing with credit. The files are byte-identical to Tone's own copies, pinned to commit `efd8296` of `Tonejs/audio`.
- **MP3:** it plays in every browser, including older iPhones, and is about a third of the OGG files' size.

**Consequences:** the credit has to stay in the footer, as `.dockerignore` leaves out `*.md`. Vite gives the samples content-hashed names, so they can be cached for a year.

## 2026-11-08: Music theory comes from Tonal

**Decision:** `tonal` is a runtime dependency, pinned exactly (6.5.1 when chosen). `src/core/` uses it for interval names, transposing (`Note.transpose("C4", "3M")` gives `E4`), chords, scales and keys. The whole `tonal` package rather than single `@tonaljs/*` modules: Vite only bundles what's imported.

**How tests handle randomness:** questions are random, so tests pass in a fixed `random` function. A test about something other than picking (answering, counting, saving) sets its question directly. A test of the picking spreads numbers evenly from 0 to 1 and checks which choices come up, and how often, not which number gives which. So reordering which number gives which choice, with the same odds, breaks no test. The tests don't count how many random numbers a question draws: nobody can hear that. They do assume a pick turns one random number into one choice, by cutting 0 to 1 into a slice per choice. A picker that drew again on a repeat would loop forever on a fixed number, and one that dealt intervals in rounds would fail the counts; changing to either needs new tests.

**Revisit when:** Tonal's next major version arrives, or a feature needs theory Tonal doesn't cover.

## 2026-11-08: Secrets are scanned with gitleaks, in CI and before each commit

**Decision:** a required CI job, `secrets`, runs gitleaks over the git history, from the official image pinned by digest, with the checkout read-only, no network and redacted output. An optional pre-commit hook in `.githooks/` runs `gitleaks git --pre-commit --staged`; each clone turns it on with `git config core.hooksPath .githooks`.

**Why:**

- **The image, not a third-party action:** it's pinned like the other images and needs nothing new allowed.
- **The whole of `HEAD`'s history:** a scan takes well under a second and covers anything committed before the job existed. Not every branch: an abandoned branch's finding once failed an unrelated PR.
- **A plain hook, not husky or the `pre-commit` framework,** which would add a dependency.
- **Hook and CI together:** the hook stops a secret before it's committed; CI covers commits that skip it.

**Consequences:** gitleaks is updated by hand, as Dependabot doesn't update images in `run:` lines. A false positive needs a `.gitleaksignore` entry with the reason, approved by the maintainer. A found secret must be rotated at its source: removing it from history doesn't make it secret again.

**Revisit when:** gitleaks misses a credential type this project uses. GitHub's own secret scanning, paid for private repositories when this was decided, is free on public ones.

## 2026-11-08: Dependabot proposes updates weekly, after 14 days

**Decision:** Dependabot version updates for `npm`, `github-actions` and `docker`, every Monday, with a 14-day cooldown.

- **Grouping:** npm minor and patch updates in one PR, majors one each; `@playwright/test` in its own group; all action updates in one PR. That keeps the queue short, as each merge makes the other PRs fall behind.
- **Never proposed:** TypeScript majors (6.0.x until typescript-eslint supports 7), `@types/node` majors, and Node image majors (LTS only).
- **Paired updates are proposed, not ignored:** `@playwright/test` must change with the `e2e` container image, and the node image with `.nvmrc`. Dependabot can't edit the other half, so its PR fails `e2e` or `container` until the matching change is pushed to its branch. A red check naming the missing half is clearer than silent drift, and ignore rules would also block security updates.

**Why the cooldown:** 14 days matches the rule for choosing versions by hand, and lets a hijacked release be found and pulled before it arrives. Security updates skip it.

**Revisit when:** the weekly batch gets too noisy, or typescript-eslint supports TypeScript 7.

## 2026-11-08: CI audits dependencies, and fails only on high or critical

**Decision:** a required CI job, `audit`, checks advisories (with `scripts/audit.mjs` since 2026-11-17, above) and runs `npm audit signatures`, on every PR and every push to `main`. It covers all packages, dev tools included. Findings below high don't fail it.

**Why:**

- **High and critical** are worth stopping a merge for. When this was decided, failing on moderate would have made CI red with no fix available: `minimatch` findings deep in ESLint's dependencies, a denial of service through glob patterns that only come from the repo's own config.
- **Dev tools too:** they run in CI with the job's access, so a vulnerable build tool matters even though it isn't shipped.
- **`npm audit signatures`** checks that each installed package matches what the registry signed when it was published, which catches tampering a vulnerability database can't.

**Consequences:** CI can go red without a code change when a new advisory is published; the fix is updating the package, or a recorded acceptance. A registry outage fails the job; re-run it.

## 2026-11-07: How releases work

**Decision:** a release workflow, started by hand with a version, releases a commit CD has already built: it checks the version is new, tags the existing image as `vX.Y.Z` without rebuilding, checks the digests match, and only then creates the git tag and the GitHub Release. An existing `vX.Y.Z` image or tag is never moved.

**Why:**

- **Starting it by hand is the approval.**
- **No rebuild:** copying the manifest within the registry means the release is exactly the image that was tested. The digest check confirms it.
- **The version is user input,** so it reaches scripts only through `env`, never written into a script.

Deploying the released image is set up privately.

## 2026-11-06: CD publishes one image per commit on `main`

**Decision:** `.github/workflows/cd.yml` runs on every push to `main`. It builds the container image, runs the same smoke test as CI, and pushes it to GitHub's container registry, tagged with its commit, using the automatic `GITHUB_TOKEN` with `packages: write`. An existing image is never overwritten.

**Why:**

- **One image per commit, tagged by commit:** a release is a specific, already-tested image, and going back means using an older tag. Nothing is rebuilt.
- **`GITHUB_TOKEN`, not a personal token:** it's created for the job, limited to this repository, and expires when the job ends. No long-lived secret is stored.
- **Smoke test before pushing:** a broken image never reaches the registry.
- **Docker login in a job-private `DOCKER_CONFIG`** under `$RUNNER_TEMP`, logged out and deleted even when a step fails, so the credential never outlives the job.
- **Workflow permissions start at `{}`:** only the job that pushes gets `packages: write`, and the workflow never runs on pull requests, so pull request code never sees a token that can write packages.

**Consequences:** CD runs alongside `main`'s CI, not after it; the ruleset only merges pull requests whose checks passed against the current `main`, and a release checks both succeeded. One push creates several package versions (an image index pointing to a platform image and a build record), so any clean-up must keep every version an index it keeps refers to.

## 2026-11-06: Container image: base images, caching and the `container` check

**Decision:**

- **Two-stage `Dockerfile`:** a Node image builds the app, and `nginxinc/nginx-unprivileged` (Alpine) serves it on port 8080. Both are pinned by tag and digest.
- **Caching rules in `docker/nginx.conf`:** hashed files under `/assets/` are cached for a year (`immutable`); `index.html` and app routes are `no-cache`; `/version.json` is `no-store`.
- **The `container` CI job** builds the image on every pull request and runs `scripts/smoke-image.sh` against it. It also fails if the `Dockerfile`'s Node version differs from `.nvmrc`.

**Why:**

- **Unprivileged nginx:** the server runs as a normal user, not root, so a bug in it gives an attacker less. Port 8080 follows, as non-root processes can't bind ports below 1024.
- **nginx's stable branch:** even minor versions (1.30.x when chosen) get fixes only; odd ones are mainline, with new features.
- **Digest pins:** a tag can be moved to a different image; a digest can't.
- **Node version check:** CI uses `.nvmrc` and the image uses the `Dockerfile`; nothing else would notice them drifting apart.
- **Caching:** Vite names every built JavaScript and CSS file by a hash of its contents, so it can be cached for long. `index.html` must always be checked, as it points at the current files.
- **Smoke test on every PR:** a broken `Dockerfile` would otherwise only show up after merging.

**Revisit when:** the nginx stable branch in use stops getting fixes, or the app needs server-side features nginx can't provide.

## 2026-11-06: e2e runs in Playwright's container image, pinned by digest

**Decision:** the `e2e` job runs in Microsoft's Playwright image, pinned by its `sha256` digest, as user ID 1001.

**Why:**

- **Preinstalled browser:** the image has Chromium and every system library it needs for that Playwright version, so the runner needs no browser packages.
- **Digest pin:** a registry tag can be re-pointed to a different image; a digest can't.
- **User 1001,** the runner account's user ID: containers run as root by default, and root-owned files left in the work directory would make later steps fail to clean up.

**Consequence:** the image tag must match `@playwright/test` in `package-lock.json`, or Playwright refuses to start because the browser build doesn't match. Upgrade both in the same pull request, with a freshly looked-up digest.

## 2026-11-06: `main` is protected by a ruleset with no bypass

**Decision:** a repository ruleset covers `main`. It requires a pull request (0 approvals, squash only), linear history, and the required checks (listed in `CLAUDE.md`) with the branch up to date. It blocks force pushes and deletion. The bypass list is empty.

**Why:**

- **Empty bypass list:** otherwise the repository admin, and any agent using the admin's credentials, could still push straight to `main`.
- **0 approvals:** GitHub doesn't let you approve your own pull request, so requiring one would block every merge with one maintainer.
- **Checks tied to the GitHub Actions app:** a required check only counts when GitHub Actions reports it, so a token that can post commit statuses can't fake a green check.

**Consequence:** renaming a CI job leaves its required check waiting forever, blocking every pull request. Change the ruleset in the same step.

## 2026-11-06: CI runs on `ubuntu-24.04`, not `ubuntu-latest`

**Decision:** CI jobs name the runner image explicitly.

**Why:** `ubuntu-latest` is an alias GitHub moves to newer Ubuntu releases on its own schedule. That would change the build environment without any commit here, so a red build couldn't be traced to a change in the repository.

**Revisit when:** GitHub announces the end of 24.04 images.

## 2026-11-06: CI cancels outdated pull request runs, never `main` runs

**Decision:** the CI concurrency group is one per branch or pull request. A new push to a pull request cancels its older run; runs on `main` always finish.

**Why:** an outdated pull request run only wastes runner time. Each commit on `main` should get a complete result, because CD builds from it.

## 2026-11-06: Short artifact retention in CI

**Decision:** coverage and Playwright reports are kept 7 days.

**Why:** they're only needed to look into a failed run, and stored artifacts count against the account's storage.

## 2026-11-06: Actions must be pinned to full commit SHAs

**Decision:** the repository setting "Require actions to be pinned to a full-length commit SHA" is on.

**Why:** a tag such as `actions/checkout@v5` can be moved to point at different code; a commit SHA can't. Pinning means a workflow always runs exactly the code that was reviewed.

**Consequence:** every `uses:` line in `.github/workflows/`, GitHub's own actions included, references a 40-character commit SHA, with the version in a comment, for example `actions/checkout@<sha> # v5.0.0`. Unpinned actions fail to run.

## 2026-11-06: TypeScript 6.0, not 7

**Decision:** `typescript` stays on 6.0.x (6.0.3 when decided), although 7.0 is out.

**Why:** typescript-eslint 8.x, which lets ESLint understand TypeScript, declares support only for TypeScript below 6.1.

**Revisit when:** typescript-eslint supports TypeScript 7.

## 2026-11-06: Pin exact versions, newest release at least two weeks old

**Decision:** dependencies are pinned to exact versions (no `^` ranges), and a new dependency starts at the newest release that is at least 14 days old, unless a fix is needed sooner.

**Why:** broken or compromised releases are usually found and pulled within days. Exact pins mean `package.json` shows the version actually in use; `package-lock.json` already locks everything else.

## 2026-11-06: Prettier formats Markdown too

**Decision:** `format:check` covers Markdown files, including `CLAUDE.md` and `docs/`.

**Why:** one consistent layout everywhere. Prettier's changes to Markdown are layout only (table padding, `_italic_` instead of `*italic*`), never wording.

**Revisit when:** the reformatting gets in the way of editing the docs; adding `*.md` to `.prettierignore` turns it off.
