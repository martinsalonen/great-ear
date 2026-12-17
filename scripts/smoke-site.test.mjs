import { PAGE_ADDRESSES } from "../src/ui/route.ts";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { afterEach, beforeEach, expect, it } from "vitest";
import {
  CACHE_BY_PATH,
  DEFAULT_CACHE,
  buildFiles,
  headersFor,
  integrityOf,
  workerFile,
} from "./hosting-files.mjs";

/** A small site with all that the smoke test looks for, by path. */
function site(digit) {
  const { version, release } = buildFiles({
    commit: digit.repeat(40),
    release: `v${digit}.0.0`,
    environment: "production",
    built: new Date(0),
  });
  const files = {
    "/": `<div id="root"></div><script src="/assets/index-${digit}.js">`,
    [`/assets/index-${digit}.js`]: "",
    "/version.json": JSON.stringify(version),
    "/release.json": JSON.stringify(release),
    "/manifest.json": "{}",
    "/manifest-staging.json": "{}",
  };
  for (let i = 0; i < 17; i++) files[`/assets/${i}.mp3`] = "";
  const list = Object.entries(files).map(([url, content]) => ({
    url,
    integrity: integrityOf(content),
  }));
  for (const path of PAGE_ADDRESSES) files[path] = files["/"];
  return { ...files, "/sw.js": workerFile(list, true) };
}

const earlier = site("1");
const deployed = site("2");

let server;
/** Answers a path: with a site to take the file from, or null for a 503. */
let answer;

beforeEach(async () => {
  server = createServer((request, response) => {
    const path = request.url;
    const from = answer(path);
    const content = from?.[path];
    response.writeHead(from ? (content === undefined ? 404 : 200) : 503, {
      ...headersFor("production"),
      "Cache-Control":
        CACHE_BY_PATH[path.startsWith("/assets/") ? "/assets/*" : path] ??
        DEFAULT_CACHE,
      "Content-Type": PAGE_ADDRESSES.includes(path)
        ? "text/html"
        : path === "/sw.js"
          ? "text/javascript"
          : "text/plain",
    });
    response.end(content);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
});

afterEach(() => {
  server.closeAllConnections();
  server.close();
});

/** Runs the smoke test for the deployed site. */
async function smokeTest() {
  const base = `http://127.0.0.1:${server.address().port}`;
  const child = spawn(
    process.execPath,
    ["scripts/smoke-site.mjs", base, "2".repeat(40), "v2.0.0", "production"],
    { env: { ...process.env, OFFLINE: "on" } },
  );
  let output = "";
  child.stdout.on("data", (data) => (output += data));
  child.stderr.on("data", (data) => (output += data));
  const code = await new Promise((resolve) => child.on("close", resolve));
  const retries = output.match(/^not yet, starting again: .*$/gm) ?? [];
  return { code, retries, output };
}

it("passes at once when the deployed version is there", async () => {
  answer = () => deployed;
  const { code, retries, output } = await smokeTest();
  expect(output).toContain("All smoke checks passed.");
  for (const path of PAGE_ADDRESSES)
    expect(output).toContain(`ok: ${path} serves the app`);
  expect(output).toContain("ok: /no-such-page answers 404");
  expect(output).toContain("ok: /assets/no-such-file.js answers 404");
  expect(retries).toEqual([]);
  expect(code).toBe(0);
});

it("doesn't pass for the earlier version after a retry", async () => {
  // The version is right at first. Then the start page fails once, a whole
  // round gets the earlier version, and only then is the new one back.
  let pages = 0;
  answer = (path) => {
    if (path === "/") pages++;
    if (path === "/" && pages === 1) return null;
    return pages === 0 || pages > 2 ? deployed : earlier;
  };
  const { code, retries } = await smokeTest();
  expect(retries).toEqual([
    "not yet, starting again: / answers 200: 503",
    expect.stringContaining("/version.json is of this commit"),
  ]);
  expect(code).toBe(0);
}, 20_000);

it("doesn't pass when only the version files are the deployed version's", async () => {
  // Asked for by themselves, they're right. The page, /sw.js and the files in
  // its list are the earlier version's, so their fingerprints match.
  let listed = false;
  let versionSeen = false;
  let settled = false;
  answer = (path) => {
    if (path === "/" && versionSeen) settled = true; // the next round
    if (settled) return deployed;
    if (path === "/sw.js") listed = true;
    if (path === "/version.json" && listed) versionSeen = true;
    return !listed && path.endsWith(".json") ? deployed : earlier;
  };
  const { code, retries } = await smokeTest();
  expect(retries).toEqual([
    expect.stringContaining("/version.json is of this commit"),
  ]);
  expect(code).toBe(0);
}, 20_000);
