#!/usr/bin/env node
// Works out the list for the "What's new" page (src/ui/Changes.tsx) and prints
// it as one line of JSON: every release's changes, from the titles of the PRs
// merged into main between its tag and the one before.
//
// The metrics job runs it on every merge to main (.github/workflows/cd.yml)
// and for each release (release.yml), and the site job puts the result in
// public/metrics.json, which Vite copies into the build. It needs the whole
// git history (fetch-depth: 0). What's public is decided in
// src/core/changelog.ts (unit-tested), so only that reaches the site.
//
// If the list can't be worked out, the page says so: the script always exits
// 0, so a hiccup here never stops a deploy. Problems are logged to stderr.
//
// Run it locally with: node scripts/metrics.mjs

import { execFileSync } from "node:child_process";
// Node runs this TypeScript module as it is, stripping the types.
import { publicChanges } from "../src/core/changelog.ts";

/** Runs a command and returns its output; throws if it fails. */
function run(command, args) {
  return execFileSync(command, args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
    maxBuffer: 64 * 1024 * 1024,
  });
}

/** The public changes merged into main in `range` (git's `a..b`). */
function changesIn(range) {
  const subjects = run("git", [
    "log",
    "--first-parent",
    "--format=%s",
    range,
  ]).split("\n");
  return publicChanges(subjects);
}

/** Every release's changes, newest first, and those not released yet. */
function allChanges() {
  const tags = run("git", ["tag", "--list", "v*", "--sort=version:refname"])
    .split("\n")
    .filter((tag) => /^v\d+\.\d+\.\d+$/.test(tag));
  const releases = tags.map((version, i) => ({
    version,
    date: run("git", ["log", "-1", "--format=%cs", version]).trim(),
    entries: changesIn(i === 0 ? version : `${tags[i - 1]}..${version}`),
  }));
  const last = tags.at(-1);
  return {
    // Merged since the last release: the next one. The page names it from
    // /release.json once it's released (the app is built before it's tagged).
    unreleased: changesIn(last ? `${last}..HEAD` : "HEAD"),
    releases: releases.reverse(),
  };
}

let changes = null;
try {
  changes = allChanges();
} catch (error) {
  console.error(`metrics: changes: ${error.message}`);
}
process.stdout.write(`${JSON.stringify({ changes })}\n`);
