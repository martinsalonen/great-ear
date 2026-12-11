# Security incidents

Every security problem this project has had: things that were exposed, and near misses that would have been, newest first. Each entry says what happened, what it could have led to, how it was found, what fixed it, and what changed so it doesn't happen again.

**What goes here:** a secret or permission reaching somewhere it shouldn't, something reachable that shouldn't be, or a change that would have caused either if it hadn't been caught. Mistakes by Claude, the AI coding agent the project is built with, count as much as anyone's.

**What never goes here:** secret values, tokens or keys, even revoked ones. Describe them ("the personal GitHub token"), never paste them. The entries also leave out addresses, host names and how the project's own machines are set up: what was learned matters, not the layout.

**The aim is learning, not blame.** Write down how it happened and what makes it less likely next time.

## Entry template

```markdown
## YYYY-MM-DD: short title

- **Status:** open / fixed / near miss
- **Severity:** low / medium / high, and why
- **What happened:**
- **Impact:** what could have happened, and whether there's any sign it did
- **How it was found:**
- **Fixed by:** the change, PR or manual step
- **To stop it happening again:**
```

## 2026-12-12: Installed GitHub Apps could start the release workflow

- **Status:** fixed. A gap found before any sign of use.
- **Severity:** low. A release only adds a version tag to an image that was already built and tested; it doesn't change what the live site runs.
- **What happened:** releases are meant to be started only by the maintainer, by hand. But any GitHub App with the Actions: write permission on this repository can start a workflow, and the AI review app installed here has that permission. No setting in the app can narrow it.
- **Impact:** an app, or whoever controlled it, could have created a release tag without the maintainer. All three releases so far were attributed to the maintainer.
- **How it was found:** while checking what the AI review app is allowed to do on this repository.
- **Fixed by:** the release job now runs only when the maintainer's account started the run (`github.triggering_actor`).
- **To stop it happening again:** before installing a GitHub App, read its permissions. Actions: write can start every workflow in the repository, including ones meant to be started only by hand.

## 2026-12-09: A key that could start deployments nearly proposed for the build machines (near miss)

- **Status:** near miss. Withdrawn before any key was created or anything was set up.
- **Severity:** medium. Had it been set up, any build could have taken the key and started a deployment or rollback of the site. Nothing was created, so nothing was exposed.
- **What happened:** a scheduled job that updates the test copy of the site was running only about twice a day. To work around it, Claude recommended a token that may start workflows, and described it as only able to start that one job. GitHub's permission can't be limited to one workflow: the token could have started any of them, including the ones that deploy the public site.
- **Impact:** anyone who obtained the token could have put an older version of the site live. That would have broken the rule that only the maintainer, by hand, changes what the public site runs.
- **How it was found:** Claude, checking what the token could do before writing the setup guide.
- **Fixed by:** the recommendation was withdrawn the same day, and the plan that recorded it was corrected. No token was created. The test copy now updates when the maintainer starts the job after a merge, with the schedule as a backup.
- **To stop it happening again:**
  - Before proposing any credential, look up everything each of its permissions allows, not what it's meant to be used for, and check that against the rules for deployment.
  - No credential that can start workflows is kept on the build machines.

## 2026-11-09: Private host names nearly published on "What's new" (near miss)

- **Status:** near miss. Caught on the test copy of the site, before any release.
- **Severity:** low. The names pointed only to private addresses, but publishing them breaks the rule that public pages name no host other than the site's own address.
- **What happened:** Claude titled a pull request with two private host names, an hour after adding the rule that pull request titles are public and must not name hosts. The "What's new" page lists merged titles, and its filter for internal words didn't know those names, so the title reached the test copy's list. A merged title can't be edited.
- **Impact:** with the next release, the two names would have been on the public site. They reveal a little about how private machines are named, nothing more.
- **How it was found:** Claude, reading the test copy's list after the next merge.
- **Fixed by:** the filter (`INTERNAL` in `src/core/changelog.ts`) now drops any host name under the project's own domain other than the public site's, and any `.local` name, with a title like this one in its unit tests.
- **To stop it happening again:** the filter catches the whole class, not just these names. Before each release, the maintainer reads the full list of changes on the test copy.

## 2026-11-09: Personal GitHub token passed to npm tools

- **Status:** fixed. The token was revoked on 2026-11-09, and the script was fixed in the pull request that added the "In numbers" card.
- **Severity:** low. The token could push branches and start workflows, including a release. But it reached only pinned versions of Vitest, Playwright and Vite, the same versions CI runs on every pull request, after `npm audit` and signature checks. There's no sign it was misused.
- **What happened:** to fill in the GitHub numbers for the "In numbers" card, Claude ran `scripts/metrics.mjs` locally, twice, with the maintainer's personal token (`gh auth token`) in `GITHUB_TOKEN`. The script starts Vitest, Playwright and Vite as child programs. Child programs inherit their parent's environment, so they, and every npm package they load, got a copy of the token.
- **Impact:** a compromised npm package in those tools could have read the token and pushed code or started a release.
- **How it was found:** a second agent reviewing the session pointed it out straight after.
- **Fixed by:**
  - The script deletes `GITHUB_TOKEN` and `GH_TOKEN` from its environment straight after reading them, before starting anything.
  - The maintainer revoked the GitHub CLI's token (**Settings → Applications → Authorized OAuth Apps → GitHub CLI → Revoke**; it's an OAuth token, so it isn't listed under personal access tokens) and logged in again with `gh auth login`.
- **To stop it happening again:**
  - Claude never runs a script that starts other programs with the personal token in its environment. Locally, such scripts run without a token, or with a fine-grained read-only one.
  - In CD, the token is read-only, scoped to the repository, and still removed before the tools start.

## 2026-11-08: Dev server nearly opened to the network that runs CI (near miss)

- **Status:** near miss. Never applied.
- **Severity:** would have been medium. The CI machines run code from pull requests, and the Vite dev server has had file-read vulnerabilities in the past. Code from a pull request could have read files on the development machine.
- **What happened:** to let a phone reach the dev server, Claude suggested a network access rule that allowed a whole address range. That range also covered the network the CI machines are on.
- **Impact:** none, because it wasn't applied.
- **How it was found:** a second agent reviewing the session flagged it before the maintainer ran it.
- **Fixed by:** the rule allows only the narrower range the phone and computers are on.
- **To stop it happening again:** access rules name the narrowest range that works, checked against a map of the networks. Claude's notes record never to suggest the wide range again.

## 2026-11-07: Password login reachable from the network that runs CI

- **Status:** fixed.
- **Severity:** medium. Code running in a CI job could have tried, without limit, to guess the password of an account with full access, because nothing watched that login for repeated failures.
- **What happened:** deployments log in to the server remotely, so the CI machines' network was allowed to reach its remote login. With the server's default settings, that also offered login with a password, for an account with full access, to the CI machines. It stayed open until it was locked down on 2026-11-07. When it opened, and so how long it was open, wasn't recorded.
- **Impact:** a malicious dependency or workflow change running in CI could have tried passwords against that account. Nothing suggests it happened. Whether the login logs were checked for that window wasn't recorded.
- **How it was found:** while setting up the deployment, on 2026-11-07. Exactly how wasn't recorded; this entry was written afterwards.
- **Fixed by:** a script that runs at every boot of the server. For connections from the CI machines, it turns off password login and allows only keys that can run one fixed command, nothing else.
- **To stop it happening again:**
  - The project's rules say never to weaken that lockdown.
  - It's rechecked after each restart of the server.
  - Letting the CI machines reach anything new now comes with the question: what else can they reach there?
