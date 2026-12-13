# Contributing

Thanks for wanting to help. Great Ear is maintained by one person, so this guide keeps things simple: agree on the work in an issue first, then send a small pull request.

## Security problems

Don't open a public issue. Report them privately, as [`SECURITY.md`](SECURITY.md) describes.

## Ideas and bugs

Open an issue with the [Bug or Feature template](https://github.com/martinsalonen/great-ear/issues/new/choose), or email [feedback@greatear.app](mailto:feedback@greatear.app) if you don't use GitHub.

## Working on a change

1. **Start in an issue.** Comment on an existing one or open a new one, and wait for the maintainer's reply before you start, so you don't spend time on something that won't be merged. Issues labelled `good first issue` are small and say how to check they're done.
2. **Branch in your fork,** named after the kind of change: `feat/…`, `fix/…`, `docs/…` or `chore/…`.
3. **Run the [checks](README.md#checks).** CI runs the same ones.
4. **Open a pull request into `main`,** fill in the template and link the issue.

### Rules for every pull request

- **One issue per pull request**, with no unrelated tidying along the way.
- **Tests:** new logic in `src/core/` comes with unit tests. Don't weaken, skip or delete an existing test to make the checks pass; if a test looks wrong, say so in the issue.
- **Title:** use [Conventional Commits](https://www.conventionalcommits.org/) (`feat: …`, `fix: …`, `docs: …`), in plain words. Titles are public: the app's "What's new" page lists them, so leave out details of private infrastructure such as servers or networks.
- **Dependencies:** ask for approval in the issue before adding, removing or upgrading any npm package. When adding or upgrading one, pin the exact version, commit the `package-lock.json` change with it, and name the package in the pull request.
- **Workflows and hosting:** discuss changes to `.github/workflows/` or `hosting/` in the issue first, and point them out in the pull request.
- **About page and README:** if your change affects what the app does with people's data, update the About page (`src/ui/About.tsx`) in the same pull request. If it affects how the app is built, tested or released, update `README.md`.

### What happens after you open it

- **CI waits for the maintainer's approval** on pull requests from outside contributors.
- **Review:** the maintainer reviews every pull request, then squash-merges it under its title.
- **Release:** a merged change goes to staging at once, and to the live site at the next release, which is started by hand.

## Good to know

- **Secret scanning (optional).** `git config core.hooksPath .githooks` turns on a pre-commit hook that runs [gitleaks](https://github.com/gitleaks/gitleaks), if it's installed. CI scans every pull request either way.
- **Old issue numbers.** References such as `(#174)` in test names and comments can predate this repository, which started at v0.24.0, so they may point to a missing or unrelated issue here.

## Licence

You keep the copyright to what you contribute. By opening a pull request, you confirm that you have the right to contribute it, and you license it under [`AGPL-3.0-only`](LICENSE). You also give the maintainer permission to distribute it in official Great Ear releases, including through app stores, and to license it under other licences approved by the [Open Source Initiative](https://opensource.org/licenses).

The piano samples have their own licence; see [`THIRD-PARTY-NOTICES.md`](THIRD-PARTY-NOTICES.md).
