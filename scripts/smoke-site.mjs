#!/usr/bin/env node
// Smoke test for a copy of the site served by Cloudflare. The container image
// has its own, scripts/smoke-image.sh: a missing file answers differently
// there, and so do some headers.
//
// Usage: node scripts/smoke-site.mjs <base URL> <commit> <release> <environment>
// Example: node scripts/smoke-site.mjs https://greatear.app <full SHA> v1.2.3 production
//
// First waits until the site shows this commit, release and environment, as
// a deploy can take a moment to reach every Cloudflare location. Then checks
// the page, the headers, the caching and that a missing file is a 404.

import { isDeepStrictEqual } from "node:util";
import { ALL_HEADERS, CACHE_BY_PATH, DEFAULT_CACHE } from "./hosting-files.mjs";

const WAIT_SECONDS = 120;

const [base, commit, release, environment] = process.argv.slice(2);
if (!environment) {
  console.error(
    "usage: smoke-site.mjs <base URL> <commit> <release> <environment>",
  );
  process.exit(2);
}

/** Fails the test unless `condition` holds. */
function check(condition, what, detail = "") {
  if (!condition) throw new Error(detail ? `${what}: ${detail}` : what);
  console.log(`ok: ${what}`);
}

/** GETs a path. Redirects aren't followed, so one fails the status check. */
async function get(path) {
  const response = await fetch(new URL(path, base), {
    redirect: "manual",
    signal: AbortSignal.timeout(15_000),
  });
  return { response, text: await response.text() };
}

/** What the site says it runs, or the reason it can't be told. */
async function running() {
  try {
    const [version, rel] = await Promise.all(
      ["/version.json", "/release.json"].map(async (path) => {
        const { response, text } = await get(path);
        if (response.status !== 200) {
          throw new Error(`${path} answered ${response.status}`);
        }
        return JSON.parse(text);
      }),
    );
    return {
      commit: version.commit,
      release: rel.release,
      environment: rel.environment,
    };
  } catch (error) {
    return { error: error.cause?.message ?? error.message };
  }
}

async function waitForVersion() {
  const expected = { commit, release, environment };
  const deadline = Date.now() + WAIT_SECONDS * 1000;
  for (;;) {
    const found = await running();
    if (isDeepStrictEqual(found, expected)) {
      console.log(`ok: runs ${release} (${commit}) as ${environment}`);
      return;
    }
    if (Date.now() >= deadline) {
      throw new Error(
        `after ${WAIT_SECONDS} s the site shows ${JSON.stringify(found)}, not ${JSON.stringify(expected)}`,
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }
}

/** Checks one response's status, security headers and Cache-Control. */
function checkHeaders(path, response, cache) {
  check(response.status === 200, `${path} answers 200`, response.status);
  const expected = { ...ALL_HEADERS, "Cache-Control": cache };
  for (const [name, value] of Object.entries(expected)) {
    const found = response.headers.get(name);
    check(found === value, `${path} sends ${name}`, `got ${found}`);
  }
}

async function main() {
  await waitForVersion();

  const index = await get("/");
  checkHeaders("/", index.response, DEFAULT_CACHE);
  check(index.text.includes('<div id="root">'), "/ serves the app");

  const asset = /\/assets\/[^"]+\.js/.exec(index.text)?.[0];
  check(asset, "/ names its script under /assets/");
  checkHeaders(asset, (await get(asset)).response, CACHE_BY_PATH["/assets/*"]);

  for (const path of ["/version.json", "/release.json"]) {
    checkHeaders(path, (await get(path)).response, CACHE_BY_PATH[path]);
  }

  for (const path of ["/no-such-page", "/assets/no-such-file.js"]) {
    const { response } = await get(path);
    check(response.status === 404, `${path} answers 404`, response.status);
  }

  console.log("All smoke checks passed.");
}

main().catch((error) => {
  console.error(`FAIL: ${error.message}`);
  process.exitCode = 1;
});
