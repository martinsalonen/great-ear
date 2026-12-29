# Great Ear

An ear-training web app. Identify intervals, chords, notes in a key and chord progressions, reproduce a melody or spot a changed note. Great Ear tracks your progress and gives you more practice with sounds you miss in identification exercises. Try it at **[greatear.app](https://greatear.app)**.

It's an installable PWA that also works offline, once its start page says "Ready to use offline". There are no accounts, ads or tracking. Your settings and stats are saved in your browser, on your device only.

<p align="center">
  <img src="docs/screenshot.png" width="300" alt="Scale degrees on a phone. The correct answer, 3 mi, is highlighted. The exercise shows the path from mi through re to do, with do lit on the piano keyboard.">
</p>

## What it trains

- **Intervals** — Name the distance between two notes played one after the other or together. You choose the scale the intervals come from, the octave and the direction. In Free practice with Melodic sound, you can add minor and major 9ths to any scale or practise them on their own.
- **Scale degrees** — A few chords set a key, then one note plays. Name its place in the key ("5 so", "♭3 me"). After a right answer you hear the way home to the key's first note, step by step.
- **Chords** — Identify triads and seventh chords, together or broken (one note at a time), in the inversions you choose.
- **Chord progressions** — Hear a short progression in a major or minor key and name each chord by its Roman numeral (I, IV, V, vi …). After Major and Minor, Borrowed chords in major keeps I as home. Listen for ♭VII, compare IV with iv, then vi with ♭VI. In C major, try C–F–C and C–Fm–C. Only one note changes, from A to A♭.
- **Melodies** — Hear a short tune in a major key and tap its scale degrees in order. Practise with unlimited replays, then try Recall with up to three hearings per tune.
- **Musical memory** — Hear two versions of a tune and tap the position of the note that changed. Start with an unscored example. For four, five and then six notes, try Practice with unlimited replay followed by One listen with a single hearing of the pair. Interruptions let you try again. A right answer earns one point and a miss costs three, down to zero. Reach eight points to advance. After answering, replay both tunes or compare just the change and its neighbours.

Each exercise opens in a course that introduces new sounds by ear as you earn points. Intervals, Scale degrees, Chords and Chord progressions also offer Free practice, where you choose what to work on.

## Feedback

Ideas, bug reports and questions about the music theory are welcome. Email **[feedback@greatear.app](mailto:feedback@greatear.app)**, or, if you have a GitHub account, [open an issue](https://github.com/martinsalonen/great-ear/issues/new/choose). Please report security problems privately instead, as [`SECURITY.md`](SECURITY.md) describes.

## How it's built

- **App:** TypeScript and React, built with Vite.
- **Sound:** the Web Audio API through [Tone.js](https://tonejs.github.io/), with sampled piano.
- **Music theory:** [Tonal](https://github.com/tonaljs/tonal).
- **Tests:** [Vitest](https://vitest.dev/) and [Playwright](https://playwright.dev/).

## Running it locally

You need the Node version in [`.nvmrc`](.nvmrc).

```sh
git clone https://github.com/martinsalonen/great-ear.git
cd great-ear
nvm install
npm ci
npx playwright install chromium      # for the end-to-end tests
npm run dev
```

To reach the dev server by a host name of your own, list it in `.env.local`: `DEV_HOSTS=devbox.example.com`, comma-separated for several. `localhost`, IP addresses and `.local` names always work.

## Page links

The start page lives at `/`. Each exercise, About and What's new has a path in [src/ui/route.ts](src/ui/route.ts). Vite serves the same HTML at those paths in development and preview. For deployment, [scripts/hosting-files.mjs](scripts/hosting-files.mjs) generates matching `_redirects` rules for Cloudflare. The smoke test checks each path and verifies that unknown paths and missing files still return 404.

The offline worker uses the same paths to open the saved start page. Both `/intervals/` and old bookmarks such as `/#/intervals` become `/intervals` in the same history entry. An older copy needs to update before the new addresses work offline.

Shared links use [the social preview](public/social-preview.png) named in `index.html`. The app skips this image when saving files for offline practice. To refresh GitHub’s repository preview, upload the same PNG under Settings → Social preview.

## Checks

CI runs these on every pull request:

| Command                | What it runs                                                |
| ---------------------- | ----------------------------------------------------------- |
| `npm run lint`         | ESLint                                                      |
| `npm run format:check` | Prettier, Markdown included (`npm run format` fixes)        |
| `npm run typecheck`    | `tsc --noEmit`                                              |
| `npm run test`         | Vitest with coverage                                        |
| `npm run build`        | `vite build` into `dist/`                                   |
| `npm run e2e`          | Playwright against the built app; run `npm run build` first |

It also audits the dependencies and scans the git history for secrets. In CI, the two sets of browser tests, `chromium` and `offline`, run side by side on separate runners, each split in shards on runners of their own. Each shard is a required check before merging.

Run just the offline browser tests with `npm run e2e -- --project=offline`. The delayed update test advances Playwright’s page clock. The service worker has its own clock, so its deadline test waits in real time.

To check the transition from hash links against the original app, set `HASH_BUILD_DIR` to an absolute path to the old build's `dist/` (including the hosting files and `sw.js`). Run `npm run e2e -- --project=offline -g "upgrade from an old bookmark"`. Without this setting the tests use the usual two local builds.

The browser tests run Chromium with audio output disabled, to save CPU. The audio clock still runs, so playback timing can still be tested. The `chromium` tests take `test` and `expect` from [`e2e/clock.ts`](e2e/clock.ts) instead of from Playwright: while an assertion waits, they wind the page’s clock and the audio clock on together, so no test sits through the piano.

On Linux, including CI, the browser tests use [DejaVu Sans](e2e/fonts/README.md) to catch layout shifts when wide text wraps on a narrow phone. The app uses the device’s own fonts.

## Project layout

| Path           | Contents                                                                      |
| -------------- | ----------------------------------------------------------------------------- |
| `src/core/`    | Question generation, answer checking, scheduling and stats, as pure functions |
| `src/audio/`   | Plays `core`'s note events with Tone.js; the piano samples                    |
| `src/ui/`      | React components                                                              |
| `src/offline/` | The service worker for offline use, and its switch                            |
| `e2e/`         | Playwright tests                                                              |
| `hosting/`     | `wrangler` and its configuration, with a lockfile of its own                  |
| `scripts/`     | Dependency audit, smoke test, hosting files and the "What's new" list         |
| `docs/`        | [How dependency updates are handled](docs/dependabot.md)                      |

Dependencies point one way: `ui` uses `audio`, which uses `core`. ESLint fails if code in `src/core/` imports React, Tone.js, `audio` or `ui`.

## Releasing

Every merge to `main` deploys to the public test copy, [staging.greatear.app](https://staging.greatear.app). Only the maintainer releases to the live site: Actions → Release → Run workflow, with the next version, such as `1.2.3`.

The workflow releases `main`'s newest commit, if that passed on staging. It builds, tags, deploys and smoke-tests it, then publishes the GitHub Release, so the newest release is always a version that passed.

Just after a deploy, Cloudflare can still serve parts of the earlier version. So if a smoke check fails, on staging or the live site, all of them start again, for up to 90 seconds. They must all pass in the same round.

- **If a step fails,** use "Re-run failed jobs", which keeps the same commit. Don't re-run an old release after a newer one is live: that would put the old version back.
- **For releases with page paths (#24),** prefer a new patch release. Rolling back to a version that only understands `#/` breaks shared links, bookmarks and the Intervals shortcut that use the new paths. If an emergency rollback crosses that boundary, `/` and `/#/intervals` still work. Restore path support in the next release.
- **If the version itself is broken and a rollback is needed,** roll back in Cloudflare's dashboard, but no further than v0.23.0, then release the fix under the next number. Versions before v0.23.0 have no `/sw.js`, so devices would keep the broken offline copy.
- **If offline use itself goes wrong,** roll back to v0.24.0, which has it switched off, or release a version with `OFFLINE` set to `false` in `src/offline/switch.ts`. Either one cleans up what devices saved.

## Contributing

Contributions are welcome. Please agree on the change in an issue first: see [`CONTRIBUTING.md`](CONTRIBUTING.md).

## Security

Please report vulnerabilities privately, as described in [`SECURITY.md`](SECURITY.md), not in a public issue.

## Licence

Great Ear's code is licensed under the [GNU Affero General Public License, version 3 only](LICENSE) (`AGPL-3.0-only`). You can use, study, change and share it. If you distribute it, or let people use a changed version over a network, you must offer them its source code under the same licence.

The licence doesn't cover the Great Ear name or logo: see [`TRADEMARKS.md`](TRADEMARKS.md). The piano samples and the bundled libraries have their own licences: see [`THIRD-PARTY-NOTICES.md`](THIRD-PARTY-NOTICES.md). The samples are the [Salamander Grand Piano](src/audio/samples/piano/README.md) by Alexander Holm, licensed [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/), and credited in the app's footer.

The built app serves these files too, as `/LICENSE.txt`, `/TRADEMARKS.txt`, `/THIRD-PARTY-NOTICES.txt` and `/THIRD-PARTY-LIBRARIES.txt`.
