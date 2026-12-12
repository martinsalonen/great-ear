# Great Ear

An ear-training web app. It plays intervals, chords, notes in a key and chord progressions, and you name what you hear. It keeps stats per item and asks more often about the ones you miss. Try it at **[greatear.app](https://greatear.app)**.

It's a PWA (Progressive Web App): a website you can install like an app, with "Add to Home Screen" on an iPhone or iPad, or "Install app" in Chrome. There are no accounts, ads or tracking. Your settings and stats are saved in your browser, on your device only.

<p align="center">
  <img src="docs/screenshot.png" width="300" alt="The scale-degrees exercise on a phone: a correct answer, 1 do, highlighted above a piano keyboard, with buttons to hear the note, its path home, and the next question.">
</p>

## What it trains

- **Intervals:** two notes, one after the other or together, and you name the distance between them. You choose the scale the intervals come from, the octave and the direction.
- **Scale degrees:** a few chords set a key, then one note plays, and you name its place in the key ("5 so", "♭3 me"). After a right answer it plays the way home to the key's first note, step by step.
- **Chords:** triads and seventh chords, together or broken (one note at a time), in the inversions you choose.
- **Chord progressions:** a short progression in a major or minor key, and you name each chord by its Roman numeral (I, IV, V, vi …).

Each exercise opens in a course that adds one new item at a time as you earn points, and introduces each new item first by ear. Free practice lets you choose everything yourself.

## Feedback

Ideas, bug reports and questions about the music theory are welcome. Email **[feedback@greatear.app](mailto:feedback@greatear.app)**, or, if you have a GitHub account, [open an issue](https://github.com/martinsalonen/great-ear/issues/new/choose). Please report security problems privately instead, as [`SECURITY.md`](SECURITY.md) describes.

## How it's built

- **TypeScript, React and Vite.** TypeScript is JavaScript with types checked before the code runs. React builds the screens. Vite is the dev server and bundles the app for the web.
- **Sound:** the browser's Web Audio API through [Tone.js](https://tonejs.github.io/), playing recorded piano samples rather than synthesised tones.
- **Music theory:** [Tonal](https://github.com/tonaljs/tonal) works out intervals, chords and scales.
- **Tests:** [Vitest](https://vitest.dev/) for unit tests, and [Playwright](https://playwright.dev/) for end-to-end tests that click through the app in a real browser.

It's made by one person together with Claude, an AI coding agent, working through issues and pull requests like any other project. The site's About page tells the whole story.

## Running it locally

You need:

- **Node.js** at the version in [`.nvmrc`](.nvmrc). Node runs JavaScript outside the browser, and the build and test tools need it. [nvm](https://github.com/nvm-sh/nvm) reads `.nvmrc` and installs the right version for you.
- **git.**

```sh
git clone https://github.com/martinsalonen/great-ear.git
cd great-ear
nvm install                          # installs and selects the Node version in .nvmrc
npm ci                               # installs the exact package versions in package-lock.json
npx playwright install chromium      # downloads the browser the end-to-end tests use (once per machine)
npm run dev                          # starts a local dev server; open the address it prints
```

`npm ci` installs packages into `node_modules/` inside the project, so nothing is installed system-wide. Use it rather than `npm install`, which can update `package-lock.json`.

To open the dev server from another device on your network by a name of your own, put the name in a file called `.env.local`, which git ignores: `DEV_HOSTS=devbox.example.com`, or several names separated by commas. Vite refuses names it doesn't know, which protects against a kind of attack called DNS rebinding. `localhost`, IP addresses and `.local` names always work.

## Checks

Every pull request runs these checks automatically (CI, continuous integration). Run the same commands before opening one:

| Command                | What it does                                                                                                    |
| ---------------------- | --------------------------------------------------------------------------------------------------------------- |
| `npm run lint`         | ESLint looks for likely bugs and bad patterns without running the code.                                         |
| `npm run format:check` | Prettier checks that code and Markdown follow one layout. `npm run format` fixes it.                            |
| `npm run typecheck`    | The TypeScript compiler checks that values are used as their types say.                                         |
| `npm run test`         | Vitest runs the unit tests (small tests of single functions) and reports coverage: which lines the tests ran.   |
| `npm run build`        | Vite bundles the app into static files in `dist/`.                                                              |
| `npm run e2e`          | Playwright opens the built app in a headless Chromium browser and clicks through it. Run `npm run build` first. |

CI also checks the dependencies for known vulnerabilities, scans the history for leaked secrets, and builds and tests the container image.

## Project layout

| Path         | Contents                                                                                                                                                                   |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/core/`  | Pure logic: question generation, answer checking, scheduling and stats. No sound, browser or React code, so it's easy to test.                                             |
| `src/audio/` | Turns note events from `core` into sound with Tone.js, and holds the piano samples.                                                                                        |
| `src/ui/`    | React components: the screens and buttons.                                                                                                                                 |
| `e2e/`       | Playwright end-to-end tests.                                                                                                                                               |
| `docker/`    | The web server configuration used in the container image.                                                                                                                  |
| `hosting/`   | The tool that uploads the site and its test copy (`wrangler`, from Cloudflare) and its settings. It has its own `package.json`, so installing the app doesn't download it. |
| `scripts/`   | Helper scripts: the dependency audit, the smoke tests (quick checks that a running copy works), the files hosting needs, and the numbers on the About page.                |
| `docs/`      | The [decision log](docs/decisions.md), which explains choices the code can't, and the [security incident log](docs/security-incidents.md).                                 |

Dependencies point one way: `ui` uses `audio`, which uses `core`. ESLint fails if code in `src/core/` imports React, Tone.js, `audio` or `ui`.

## Container image

The app can also run from a container image: a package holding the built app and the web server that serves it, which runs the same way on any machine with Docker. The [`Dockerfile`](Dockerfile) builds it in two stages. A Node image builds the app, and then only the built files are copied into a small [nginx-unprivileged](https://hub.docker.com/r/nginxinc/nginx-unprivileged) image, which serves them on port 8080 as a non-root user.

```sh
docker build --build-arg GIT_SHA="$(git rev-parse HEAD)" -t great-ear .
docker run --rm -p 8080:8080 great-ear     # then open http://localhost:8080
scripts/smoke-image.sh http://localhost:8080 "$(git rev-parse HEAD)"
```

## Releasing

Cloudflare serves the app's files, for the test copy and the live site. Only the maintainer can release:

1. Check the change on [staging.greatear.app](https://staging.greatear.app), the test copy.
2. On GitHub, open Actions → Release → Run workflow, and give the next version, such as `1.2.3`.

The workflow takes `main`'s newest commit, and stops unless that commit passed its tests on the test copy. It builds the app, marks the commit with the version (a git tag), puts the build live, and runs a smoke test: a quick check that the site works. Only then does it publish the GitHub Release, so the newest one there is always a version that passed.

- **If a step fails,** use "Re-run failed jobs", which keeps the same commit. Don't re-run an old release after a newer one is live: that would put the old version back.
- **If the version itself is broken,** go back to an earlier one in Cloudflare's dashboard (a rollback), then release the fix under the next number.

## How changes are made

- Each change starts as an issue and arrives through a pull request into `main`. Nobody commits to `main` directly, and the checks above must pass before a merge.
- Commit messages and pull request titles follow [Conventional Commits](https://www.conventionalcommits.org/) (`feat: …`, `fix: …`, `docs: …`). Pull requests are squash-merged, so each becomes one commit on `main`. Their titles are public: the app's "What's new" page lists them.
- Every merge goes to a public test copy, [staging.greatear.app](https://staging.greatear.app), so a change can be tried before it's released. The maintainer checks it there, then releases it to the live site by hand. That's why a merged change can take a while to appear.

Contributions are welcome. Before starting work on a pull request, please open an issue or comment on an existing one, so the change can be agreed first. See [`CONTRIBUTING.md`](CONTRIBUTING.md) for details. Ideas and bug reports are welcome too, as [Feedback](#feedback) describes.

## Security

Please report vulnerabilities privately, as described in [`SECURITY.md`](SECURITY.md), not in a public issue.

## Licence

The code is under the [MIT License](LICENSE). The piano samples are not: they're the [Salamander Grand Piano](src/audio/samples/piano/README.md) by Alexander Holm, licensed [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/), and credited in the app's footer. [`THIRD-PARTY-NOTICES.md`](THIRD-PARTY-NOTICES.md) has their licence and the other notices. The built app serves both files too, as `/LICENSE.txt` and `/THIRD-PARTY-NOTICES.txt`.
