#!/usr/bin/env node
// Adds the files Cloudflare needs to a finished build in dist/:
//
// - _redirects: the page paths which serve the same HTML as /.
// - _headers: which HTTP headers to send. Cloudflare reads it and doesn't
//   serve it. Made from src/securityHeaders.ts, so there's no copy to keep in
//   step.
// - version.json: the commit and the build time.
// - release.json: the version (or sha-<commit>) and the environment.
// - sw.js: the service worker for offline use, with the list of app files,
//   or the removal worker while that's switched off
//   (src/offline/switch.ts). Last, so the list has the files above too.
//
// Usage, after `npm run build`:
//   GIT_SHA=<full commit> APP_RELEASE=<vX.Y.Z or sha-<commit>> \
//     APP_ENVIRONMENT=<staging or production> node scripts/hosting-files.mjs
//
// The browser tests pass another folder than dist/, and OFFLINE=on or off.

import { createHash } from "node:crypto";
import {
  existsSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join, relative, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { PAGE_ADDRESSES } from "../src/ui/route.ts";
import { offlineOn } from "../src/offline/switch.ts";
import {
  HOSTING_HEADERS,
  SECURITY_HEADERS,
  STAGING_HEADERS,
} from "../src/securityHeaders.ts";

/** Serve the app at each page address without redirecting or hiding 404s. */
export function redirectsFile() {
  return PAGE_ADDRESSES.filter((path) => path !== "/")
    .map((path) => `${path} / 200\n`)
    .join("");
}

/** The headers on every response of an environment, apart from Cache-Control. */
export function headersFor(environment) {
  return {
    ...SECURITY_HEADERS,
    ...HOSTING_HEADERS,
    ...(environment === "staging" ? STAGING_HEADERS : {}),
  };
}

/** Cache-Control for everything the paths below don't name. */
export const DEFAULT_CACHE = "no-cache";

/** Cache-Control by path. */
export const CACHE_BY_PATH = {
  // Vite puts a content hash in these names, so a changed file gets a new one.
  "/assets/*": "public, max-age=31536000, immutable",
  // Read by the smoke test and the app to tell which build is running.
  "/version.json": "no-store",
  "/release.json": "no-store",
};

/**
 * The text of the _headers file. When several rules match a path, Cloudflare
 * joins their values with a comma, so each specific rule first removes the
 * general Cache-Control ("! Cache-Control") and then sets its own.
 */
export function headersFile(environment) {
  const rule = (path, lines) =>
    [path, ...lines.map((line) => `  ${line}`)].join("\n");
  return (
    [
      rule("/*", [
        ...Object.entries(headersFor(environment)).map(
          ([name, value]) => `${name}: ${value}`,
        ),
        `Cache-Control: ${DEFAULT_CACHE}`,
      ]),
      ...Object.entries(CACHE_BY_PATH).map(([path, value]) =>
        rule(path, ["! Cache-Control", `Cache-Control: ${value}`]),
      ),
    ].join("\n\n") + "\n"
  );
}

/** The contents of version.json and release.json; throws on a bad value. */
export function buildFiles({ commit, release, environment, built }) {
  if (!/^[0-9a-f]{40}$/.test(commit ?? "")) {
    throw new Error(`GIT_SHA must be a full commit SHA, got: ${commit}`);
  }
  if (environment !== "staging" && environment !== "production") {
    throw new Error(
      `APP_ENVIRONMENT must be staging or production, got: ${environment}`,
    );
  }
  if (release !== `sha-${commit}` && !/^v\d+\.\d+\.\d+$/.test(release ?? "")) {
    throw new Error(
      `APP_RELEASE must be vX.Y.Z or sha-<GIT_SHA>, got: ${release}`,
    );
  }
  return {
    version: { commit, built: built.toISOString().replace(/\.\d+Z$/, "Z") },
    release: { release, environment },
  };
}

const source = (name) =>
  readFileSync(new URL(`../src/offline/${name}`, import.meta.url), "utf8");

/** A file's fingerprint, in the form browsers check downloads against. */
export function integrityOf(content) {
  return `sha256-${createHash("sha256").update(content).digest("base64")}`;
}

/**
 * Every file to save for offline use, by its public address,
 * with its fingerprint. index.html is "/": Cloudflare redirects its own name
 * there. _headers and _redirects aren't served.
 * Browsers look after sw.js themselves. Only link previews use the banner.
 */
export function listFiles(dir) {
  return readdirSync(dir, { recursive: true })
    .map((name) => join(dir, name))
    .filter((path) => statSync(path).isFile())
    .map((path) => ({ path, name: relative(dir, path).split(sep).join("/") }))
    .filter(
      ({ name }) =>
        !["_headers", "_redirects", "sw.js", "social-preview.png"].includes(
          name,
        ),
    )
    .map(({ path, name }) => ({
      url: name === "index.html" ? "/" : encodeURI(`/${name}`),
      integrity: integrityOf(readFileSync(path)),
    }))
    .sort((a, b) => (a.url < b.url ? -1 : 1));
}

/**
 * The text of sw.js. With offline use on, the worker with its file list; its
 * store is named after all of that, so two builds never share one, even of
 * the same commit. With it off, the removal worker.
 */
export function workerFile(files, on = offlineOn()) {
  if (!on) return source("removal-worker.js");
  const worker = source("worker.js");
  const pages = PAGE_ADDRESSES;
  const digest = createHash("sha256")
    .update(worker)
    .update(JSON.stringify({ files, pages }))
    .digest("hex");
  const build = { store: `great-ear-${digest.slice(0, 32)}`, files, pages };
  // A function, so a "$" in the list isn't taken for a replacement pattern.
  return worker.replace(
    "const BUILD = __BUILD__;",
    () => `const BUILD = ${JSON.stringify(build)};`,
  );
}

/** The list in a served sw.js, or null if it's not the offline worker. */
export function filesInWorker(text) {
  const build = /^const BUILD = (\{.*\});$/m.exec(text)?.[1];
  return build ? JSON.parse(build).files : null;
}

function main(dir) {
  if (!existsSync(join(dir, "index.html"))) {
    throw new Error(`No ${dir}/index.html: run \`npm run build\` first`);
  }
  const files = buildFiles({
    commit: process.env.GIT_SHA,
    release: process.env.APP_RELEASE,
    environment: process.env.APP_ENVIRONMENT,
    built: new Date(),
  });
  const write = (name, text) => writeFileSync(join(dir, name), text);
  write("version.json", JSON.stringify(files.version) + "\n");
  write("release.json", JSON.stringify(files.release) + "\n");
  write("_redirects", redirectsFile());
  write("_headers", headersFile(files.release.environment));
  write("sw.js", workerFile(listFiles(dir)));
  console.log(
    `Wrote version.json, release.json, _redirects, _headers and sw.js (offline use ${offlineOn() ? "on" : "off"}) to ${dir}/`,
  );
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  try {
    main(process.argv[2] ?? "dist");
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
