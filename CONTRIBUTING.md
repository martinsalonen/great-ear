# Contributing

Thanks for wanting to help. Great Ear is maintained by one person, so this guide keeps things simple: agree on the work in an issue first, then send a small pull request.

**Status:** pull requests from forks are still being tested. Until the README says they're open, please don't send one yet. You can already open issues and comment on them.

## Security problems

Don't open a public issue. Report them privately, as [`SECURITY.md`](SECURITY.md) describes.

## Ideas and bugs

Open an issue with the [Bug or Feature template](https://github.com/martinsalonen/great-ear/issues/new/choose), or email [feedback@greatear.app](mailto:feedback@greatear.app) if you don't use GitHub.

## Working on a change

1. **Start in an issue.** Comment on an existing issue you'd like to take, or open a new one describing what you'd change. Then wait for the maintainer's reply before you start, so you don't spend time on something that won't be merged. Issues labelled `good first issue` are small and say how to check they're done.
2. **Fork, clone and branch.** A fork is your own copy of the repository on GitHub; you can't push to this one directly. Clone **your fork** (its green Code button gives the address), then make a branch named after the kind of change: `feat/…`, `fix/…`, `docs/…` or `chore/…`.
3. **Set up and run the checks.** Follow the [README](README.md#running-it-locally) from `cd great-ear` onward: its `git clone` line is for people who only want to run the app. It also explains the six checks. Run them all before opening the pull request; CI (continuous integration: the checks GitHub runs on every pull request) runs the same ones.
4. **Open a pull request into `main`.** Fill in the template: what changed, why, and how you tested it. Link the issue.

### Rules for every pull request

- **One issue per pull request**, with no unrelated tidying along the way.
- **Tests:** new logic in `src/core/` comes with unit tests. Don't weaken, skip or delete an existing test to make the checks pass; if a test looks wrong, say so in the issue.
- **Title:** use [Conventional Commits](https://www.conventionalcommits.org/) (`feat: …`, `fix: …`, `docs: …`), in plain words. Titles are public: the app's "What's new" page lists them, so leave out details of private infrastructure such as servers or networks.
- **Dependencies:** ask for approval in the issue before adding, removing or upgrading any npm package. When adding or upgrading one, pin the exact version, commit the `package-lock.json` change with it, and name the package in the pull request.
- **Workflows and the Dockerfile:** discuss changes to `.github/workflows/` or the `Dockerfile` in the issue first, and point them out in the pull request.
- **About page:** if your change affects how the app is built, tested, deployed or secured, or what it does with people's data, update the About page (`src/ui/About.tsx`) in the same pull request.

### What happens after you open it

- **CI waits for approval.** For contributors outside the project, GitHub holds the checks until the maintainer approves the run. That's a safety measure, because the checks run your code; it isn't a judgement on the change.
- **Review:** the maintainer reviews every pull request. Pull requests are squash-merged: all their commits become one commit on `main`, named by the pull request's title.
- **Release:** a merged change reaches the live site at the next release, which the maintainer starts by hand, so it can take a while to appear.

## Writing code yourself or with AI

Both are welcome. Whichever way you work, read your own diff before you open the pull request, explain what changed, and say how you tested it.

## Good to know

- **Secret scanning before each commit (optional).** The repository has a git hook that stops a commit containing something that looks like a password or key. Turn it on once per clone with `git config core.hooksPath .githooks`. It needs [gitleaks](https://github.com/gitleaks/gitleaks) installed; without it, the hook only prints a warning and lets the commit through. CI scans every pull request either way.
- **Old issue numbers.** Some references such as `(#174)` in test names and comments predate this public repository, so they may point to a missing or unrelated issue here.

## Licence

Code you contribute is under the [MIT License](LICENSE), like the rest of the code. The piano samples have their own licence; see [`THIRD-PARTY-NOTICES.md`](THIRD-PARTY-NOTICES.md).
