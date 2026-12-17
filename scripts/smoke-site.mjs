#!/usr/bin/env node
// Smoke test for a deployed copy of the site: staging or production.
//
// Usage: node scripts/smoke-site.mjs <base URL> <commit> <release> <environment>
// Example: node scripts/smoke-site.mjs https://greatear.app <full SHA> v1.2.3 production
//
// First waits until the site shows this commit, release and environment, as
// a deploy can take a moment to reach every Cloudflare location. Then checks
// the page, the headers, the caching and that a missing file is a 404, and
// that /sw.js is the right one for offline use: with it on, that every file
// in its list is there and has the right fingerprint, as one that didn't
// would keep devices from saving the app.
//
// Just after a deploy, Cloudflare can still answer some requests with the
// earlier version, also once others show the new one. So if a check fails, all
// of them start again, for up to RETRY_SECONDS. The test only passes when they
// all pass in one go, for this commit, release and environment.

import { isDeepStrictEqual } from "node:util";
import { PAGE_ADDRESSES } from "../src/ui/route.ts";
import { offlineOn } from "../src/offline/switch.ts";
import {
  CACHE_BY_PATH,
  DEFAULT_CACHE,
  filesInWorker,
  headersFor,
  integrityOf,
  workerFile,
} from "./hosting-files.mjs";

const WAIT_SECONDS = 120;
const RETRY_SECONDS = 90;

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
  const body = Buffer.from(await response.arrayBuffer());
  return { response, body, text: body.toString("utf8") };
}

/**
 * Checks that /version.json and /release.json name what was deployed. Other
 * paths pass: they don't say which version they're from.
 */
function checkVersion(path, text) {
  if (path === "/version.json") {
    const found = JSON.parse(text).commit;
    check(found === commit, `${path} is of this commit`, `got ${found}`);
  } else if (path === "/release.json") {
    const found = JSON.parse(text);
    check(
      isDeepStrictEqual(found, { release, environment }),
      `${path} is of this release`,
      `got ${text.trim()}`,
    );
  }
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
  const expected = { ...headersFor(environment), "Cache-Control": cache };
  for (const [name, value] of Object.entries(expected)) {
    const found = response.headers.get(name);
    check(found === value, `${path} sends ${name}`, `got ${found}`);
  }
  if (environment === "production") {
    const robots = response.headers.get("X-Robots-Tag");
    check(robots === null, `${path} may be in search results`, `got ${robots}`);
  }
}

/** Checks /sw.js, and with offline use on, every file it lists. */
async function checkWorker(index) {
  const { response, text } = await get("/sw.js");
  checkHeaders("/sw.js", response, DEFAULT_CACHE);
  const type = response.headers.get("Content-Type") ?? "";
  check(
    /^(text|application)\/javascript\b/.test(type),
    "/sw.js is JavaScript",
    type,
  );
  if (!offlineOn()) {
    check(text === workerFile([], false), "/sw.js is the removal worker");
    return;
  }
  const files = filesInWorker(text);
  check(files, "/sw.js has a file list");
  check(text === workerFile(files, true), "/sw.js is this commit's worker");
  const urls = files.map((file) => file.url);
  const needed = [
    "/",
    "/version.json",
    "/release.json",
    "/manifest.json",
    "/manifest-staging.json",
    ...index.matchAll(/(?:src|href)="(\/[^"]+)"/g).map(([, url]) => url),
  ];
  for (const url of needed) check(urls.includes(url), `the list has ${url}`);
  const samples = urls.filter((url) => url.endsWith(".mp3")).length;
  check(samples === 17, "the list has all 17 piano samples", samples);
  for (const { url, integrity } of files) {
    const { response, body, text } = await get(url);
    check(
      response.status === 200 && integrityOf(body) === integrity,
      `${url} matches its fingerprint`,
      `status ${response.status}`,
    );
    // An earlier version's list and files match each other too.
    checkVersion(url, text);
  }
}

async function checkSite() {
  const index = await get("/");
  checkHeaders("/", index.response, DEFAULT_CACHE);
  check(index.text.includes('<div id="root">'), "/ serves the app");

  for (const path of PAGE_ADDRESSES) {
    if (path === "/") continue;
    const { response, body } = await get(path);
    checkHeaders(path, response, DEFAULT_CACHE);
    check(
      response.headers.get("Content-Type")?.startsWith("text/html"),
      `${path} is HTML`,
    );
    check(body.equals(index.body), `${path} serves the app`);
  }

  const asset = /\/assets\/[^"]+\.js/.exec(index.text)?.[0];
  check(asset, "/ names its script under /assets/");
  checkHeaders(asset, (await get(asset)).response, CACHE_BY_PATH["/assets/*"]);

  for (const path of ["/version.json", "/release.json"]) {
    const { response, text } = await get(path);
    checkHeaders(path, response, CACHE_BY_PATH[path]);
    checkVersion(path, text);
  }

  for (const path of ["/no-such-page", "/assets/no-such-file.js"]) {
    const { response } = await get(path);
    check(response.status === 404, `${path} answers 404`, response.status);
  }

  await checkWorker(index.text);
}

async function main() {
  await waitForVersion();
  const deadline = Date.now() + RETRY_SECONDS * 1000;
  for (;;) {
    try {
      await checkSite();
      break;
    } catch (error) {
      if (Date.now() >= deadline) throw error;
      console.log(`not yet, starting again: ${error.message}`);
      await new Promise((resolve) => setTimeout(resolve, 3000));
    }
  }
  console.log("All smoke checks passed.");
}

main().catch((error) => {
  console.error(`FAIL: ${error.message}`);
  process.exitCode = 1;
});
