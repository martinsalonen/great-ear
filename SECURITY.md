# Security policy

Great Ear is a personal project: an ear-training web app with no accounts, no server-side data and no tracking. Your settings and stats stay in your browser. Still, if you find a security problem, I'd like to hear about it.

## Reporting a vulnerability

Please **don't open a public issue**. Report it privately instead:

1. Open the repository's **Security** tab.
2. Choose **Report a vulnerability**. This is GitHub's private vulnerability reporting: only you and the maintainer can see the report.

Say what you found, how to reproduce it, and what you think the impact is. A proof of concept helps, but isn't required.

## What to expect

- This is maintained by one person in their spare time, so replies are best effort. I aim to acknowledge a report within a week.
- I'll tell you whether I can reproduce it and what I plan to do. Once it's fixed, I'll credit you in the pull request that fixes it, unless you'd rather not be named.
- Please give me a reasonable time to fix it before you publish details.

## What's in scope

- The code in this repository, including the container image it builds and its web server configuration (`docker/nginx.conf`).
- The live site at `https://greatear.app`, as long as testing stays gentle: no denial-of-service, no automated scanning that floods the site, and nothing that affects other visitors.

Only the newest release, the one the live site runs, gets fixes. There are no older supported versions.

## Out of scope

- Findings that only affect a development tool on a developer's own machine, with no way to reach the app or its users. Those are welcome as ordinary issues.
- Reports produced by automated scanners without a demonstrated impact.
