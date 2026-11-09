#!/usr/bin/env node
// Works out the numbers for the "In numbers" card on "How is this built?"
// (src/ui/About.tsx) and prints them as one line of JSON.
//
// CD's metrics job runs it on every merge to main (.github/workflows/cd.yml),
// and the image job puts the result in public/metrics.json, which Vite copies
// into the build. It needs the whole git history (fetch-depth: 0) and
// node_modules. With GITHUB_TOKEN and GITHUB_REPOSITORY set, it also asks the
// GitHub API for pull requests, issues, required checks and run times; a token
// with read access is enough.
//
// Each number is worked out on its own. One that can't be is left out, and the
// card simply doesn't show it: the script always exits 0, so a hiccup here
// never stops a deploy. Problems are logged to stderr, never the token.
//
// Run it locally with: node scripts/metrics.mjs

import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
// Node runs this TypeScript module as it is, stripping the types.
import {
  canListChanges,
  isEarlyRelease,
  publicChanges,
} from "../src/core/changelog.ts";

const tmp = mkdtempSync(join(process.env.RUNNER_TEMP ?? tmpdir(), "metrics-"));

/** Runs a command and returns its output; throws if it fails. */
function run(command, args) {
  return execFileSync(command, args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
    maxBuffer: 64 * 1024 * 1024,
  });
}

/** Works out one number, or logs why it couldn't and returns null. */
async function attempt(name, work) {
  try {
    const value = await work();
    return value ?? null;
  } catch (error) {
    console.error(`metrics: ${name}: ${error.message}`);
    return null;
  }
}

/** Every file under `dir` whose name matches `pattern`. */
function filesIn(dir, pattern) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && pattern.test(entry.name))
    .map((entry) => join(entry.parentPath, entry.name));
}

function median(values) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

// --- GitHub API -------------------------------------------------------------

// Only this script's own API calls use the token. It's removed from the
// environment straight away, so the npm tools started below (Vitest,
// Playwright, Vite, and every package they load) never get a copy.
const token = process.env.GITHUB_TOKEN;
delete process.env.GITHUB_TOKEN;
delete process.env.GH_TOKEN;
const repository = process.env.GITHUB_REPOSITORY;

/** GETs every page of a list from the repository's API. */
async function github(path) {
  if (!token || !repository) throw new Error("no GITHUB_TOKEN or repository");
  const items = [];
  let url = `https://api.github.com/repos/${repository}${path}`;
  while (url) {
    // The next page's address comes from the response: only ever send the
    // token to GitHub's API itself.
    if (new URL(url).origin !== "https://api.github.com") {
      throw new Error(`refusing to send the token to ${new URL(url).origin}`);
    }
    const response = await fetch(url, {
      headers: {
        accept: "application/vnd.github+json",
        authorization: `Bearer ${token}`,
        "x-github-api-version": "2022-11-28",
      },
    });
    if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
    const data = await response.json();
    if (!Array.isArray(data)) return data;
    items.push(...data);
    url = /<([^>]+)>;\s*rel="next"/.exec(
      response.headers.get("link") ?? "",
    )?.[1];
  }
  return items;
}

/**
 * Runs `work` on every item, at most `limit` at a time, and returns the
 * results in the items' order. GitHub asks API clients not to send many
 * requests at once, so this keeps a handful in flight instead of all.
 */
async function mapLimited(items, limit, work) {
  const results = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next++;
      results[index] = await work(items[index]);
    }
  }
  const workers = Math.min(limit, items.length);
  await Promise.all(Array.from({ length: workers }, () => worker()));
  return results;
}

/** How many API requests the script keeps in flight at once. */
const API_LIMIT = 5;

/** The median duration, in minutes, of a workflow's recent successful runs. */
async function runMinutes(workflow, event) {
  const { workflow_runs: runs } = await github(
    `/actions/workflows/${workflow}/runs?event=${event}&status=success&per_page=30`,
  );
  const minutes = runs.map(
    (run) =>
      (Date.parse(run.updated_at) - Date.parse(run.run_started_at)) / 60000,
  );
  const value = median(minutes.filter((m) => Number.isFinite(m) && m > 0));
  return value === null ? null : Math.round(value * 10) / 10;
}

const mentionsClaude = (text) => /@claude\b/i.test(text ?? "");

// --- The numbers ------------------------------------------------------------

const metrics = { version: 1, generated: new Date().toISOString() };

metrics.firstCommit = await attempt("first commit", () => {
  const roots = run("git", ["rev-list", "--max-parents=0", "HEAD"])
    .trim()
    .split("\n");
  const dates = roots.map((sha) =>
    run("git", ["show", "-s", "--format=%cI", sha]).trim(),
  );
  return dates.sort()[0];
});

metrics.commits = await attempt("commits", () =>
  Number(run("git", ["rev-list", "--count", "HEAD"])),
);

metrics.releases = await attempt(
  "releases",
  () =>
    run("git", ["tag", "--list", "v*"])
      .split("\n")
      .filter((tag) => /^v\d+\.\d+\.\d+$/.test(tag)).length,
);

// Commits Claude wrote or co-wrote: by Claude on GitHub, or with a
// "Co-Authored-By: Claude …" line from a local session.
metrics.claudeShare = await attempt("Claude's share", () => {
  const commits = run("git", ["log", "--format=%an%x00%B%x1e"])
    .split("\x1e")
    .map((text) => text.trim())
    .filter(Boolean);
  const byClaude = commits.filter((commit) => {
    const [author, body] = commit.split("\0");
    return (
      /claude/i.test(author ?? "") ||
      /co-authored-by:\s*claude/i.test(body ?? "")
    );
  });
  if (commits.length === 0) return null;
  return Math.round((byClaude.length / commits.length) * 100);
});

// The numbers from GitHub's API, requested together rather than one after
// another: each request mostly waits on the network.
const [pullRequests, claudeIssues, requiredChecks, ciMinutes, cdMinutes] =
  await Promise.all([
    attempt("pull requests", async () => {
      const pulls = await github("/pulls?state=closed&per_page=100");
      return pulls.filter((pull) => pull.merged_at).length;
    }),

    // Issues where a person asked Claude for something with "@claude".
    attempt("issues with @claude", async () => {
      const issues = (await github("/issues?state=all&per_page=100")).filter(
        (issue) => !issue.pull_request,
      );
      const asked = await mapLimited(issues, API_LIMIT, async (issue) => {
        if (mentionsClaude(issue.body)) return true;
        if (issue.comments === 0) return false;
        const comments = await github(
          `/issues/${issue.number}/comments?per_page=100`,
        );
        return comments.some(
          (c) => c.user?.type !== "Bot" && mentionsClaude(c.body),
        );
      });
      return asked.filter(Boolean).length;
    }),

    attempt("required checks", async () => {
      const rules = await github("/rules/branches/main");
      const checks = rules
        .filter((rule) => rule.type === "required_status_checks")
        .flatMap((rule) => rule.parameters.required_status_checks)
        .map((check) => check.context);
      return new Set(checks).size || null;
    }),

    attempt("CI time", () => runMinutes("ci.yml", "pull_request")),
    attempt("CD time", () => runMinutes("cd.yml", "push")),
  ]);
Object.assign(metrics, {
  pullRequests,
  claudeIssues,
  requiredChecks,
  ciMinutes,
  cdMinutes,
});

// Unit tests and coverage, from one Vitest run.
const vitest = join(tmp, "vitest.json");
const coverage = join(tmp, "coverage");
try {
  run("npx", [
    "vitest",
    "run",
    "--reporter=json",
    `--outputFile=${vitest}`,
    "--coverage",
    "--coverage.reporter=json-summary",
    `--coverage.reportsDirectory=${coverage}`,
  ]);
} catch (error) {
  console.error(`metrics: vitest: ${error.message}`);
}
metrics.unitTests = await attempt(
  "unit tests",
  () => JSON.parse(readFileSync(vitest, "utf8")).numTotalTests,
);
// Line coverage of the logic in src/core/, which the unit tests are for.
metrics.coreCoverage = await attempt("coverage", () => {
  const summary = JSON.parse(
    readFileSync(join(coverage, "coverage-summary.json"), "utf8"),
  );
  const core = Object.entries(summary).filter(([file]) =>
    file.includes("/src/core/"),
  );
  const total = core.reduce((sum, [, file]) => sum + file.lines.total, 0);
  const covered = core.reduce((sum, [, file]) => sum + file.lines.covered, 0);
  return total ? Math.round((covered / total) * 100) : null;
});

metrics.browserTests = await attempt("browser tests", () => {
  const match = /Total: (\d+) tests?/.exec(
    run("npx", ["playwright", "test", "--list"]),
  );
  return match ? Number(match[1]) : null;
});

// Download sizes, from a build of its own.
const dist = join(tmp, "dist");
try {
  run("npx", [
    "vite",
    "build",
    "--outDir",
    dist,
    "--emptyOutDir",
    "--logLevel",
    "error",
  ]);
} catch (error) {
  console.error(`metrics: vite build: ${error.message}`);
}
metrics.appKb = await attempt("app size", () => {
  const files = filesIn(dist, /\.(js|css|html)$/);
  if (files.length === 0) return null;
  const bytes = files.reduce(
    (sum, file) => sum + gzipSync(readFileSync(file)).length,
    0,
  );
  return Math.round(bytes / 1024);
});
metrics.samplesMb = await attempt("samples size", () => {
  const files = filesIn(dist, /\.mp3$/);
  if (files.length === 0) return null;
  const bytes = files.reduce((sum, file) => sum + statSync(file).size, 0);
  return Math.round((bytes / 1024 / 1024) * 10) / 10;
});

metrics.typescriptLines = await attempt("lines of TypeScript", () =>
  [...filesIn("src", /\.tsx?$/), ...filesIn("e2e", /\.tsx?$/)].reduce(
    (sum, file) =>
      sum +
      readFileSync(file, "utf8")
        .split("\n")
        .filter((line) => line.trim()).length,
    0,
  ),
);

metrics.runtimeLibraries = await attempt(
  "runtime libraries",
  () =>
    Object.keys(
      JSON.parse(readFileSync("package.json", "utf8")).dependencies ?? {},
    ).length,
);

metrics.decisions = await attempt(
  "decisions",
  () =>
    (readFileSync(join("docs", "decisions.md"), "utf8").match(/^## /gm) ?? [])
      .length,
);

// The security log (docs/security-incidents.md): one "## YYYY-MM-DD: …"
// section per incident, each with a "**Status:**" line that starts with
// "fixed", "near miss" or something else, which counts as still open.
const incidents = await attempt("security incidents", () => {
  const log = readFileSync(join("docs", "security-incidents.md"), "utf8");
  const statuses = log
    .split(/^## \d{4}-\d{2}-\d{2}:/m)
    .slice(1)
    .map((entry) => /\*\*Status:\*\*\s*(.*)/.exec(entry)?.[1]?.trim() ?? "");
  return {
    total: statuses.length,
    nearMisses: statuses.filter((s) => /^near miss/i.test(s)).length,
    open: statuses.filter((s) => !/^(fixed|near miss)/i.test(s)).length,
  };
});
metrics.securityIncidents = incidents?.total ?? null;
metrics.nearMisses = incidents?.nearMisses ?? null;
metrics.openIncidents = incidents?.open ?? null;

// The "What's new" page (src/ui/Changes.tsx): every release's changes, from
// the titles of the PRs merged into main between its tag and the one before.
// What's public is decided in src/core/changelog.ts (unit-tested), so only
// that reaches the site.

/** The public changes merged into main in `range` (git's `a..b`). */
function changesIn(range, early) {
  const subjects = run("git", [
    "log",
    "--first-parent",
    "--format=%s",
    range,
  ]).split("\n");
  return publicChanges(subjects, early);
}

metrics.changes = await attempt("changes", () => {
  const tags = run("git", ["tag", "--list", "v*", "--sort=version:refname"])
    .split("\n")
    .filter((tag) => /^v\d+\.\d+\.\d+$/.test(tag));
  // Fails closed: without the tags, early history can't be limited.
  if (!canListChanges(tags)) {
    throw new Error("no release tags to tell early history apart; no list");
  }
  const releases = tags.map((version, i) => ({
    version,
    date: run("git", ["log", "-1", "--format=%cs", version]).trim(),
    entries: changesIn(
      i === 0 ? version : `${tags[i - 1]}..${version}`,
      isEarlyRelease(version),
    ),
  }));
  const last = tags.at(-1);
  return {
    // Merged since the last release: the next one. The page names it from
    // /release.json once it's released (the image is built before that).
    // Merged after the last tag, so after v0.8.0: never early.
    unreleased: changesIn(last ? `${last}..HEAD` : "HEAD", false),
    releases: releases.reverse(),
  };
});

rmSync(tmp, { recursive: true, force: true });
process.stdout.write(`${JSON.stringify(metrics)}\n`);
