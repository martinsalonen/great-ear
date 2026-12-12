#!/usr/bin/env node
// Adds the files Cloudflare needs to a finished build in dist/:
//
// - _headers: which HTTP headers to send. Cloudflare reads it and doesn't
//   serve it. Made from src/securityHeaders.ts, so there's no copy to keep in
//   step.
// - version.json: the commit and the build time.
// - release.json: the version (or sha-<commit>) and the environment.
//
// Usage, after `npm run build`:
//   GIT_SHA=<full commit> APP_RELEASE=<vX.Y.Z or sha-<commit>> \
//     APP_ENVIRONMENT=<staging or production> node scripts/hosting-files.mjs
//
// The container image makes its own version.json and release.json (Dockerfile).

import { existsSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { HOSTING_HEADERS, SECURITY_HEADERS } from "../src/securityHeaders.ts";

/** Every header all responses carry, apart from Cache-Control. */
export const ALL_HEADERS = { ...SECURITY_HEADERS, ...HOSTING_HEADERS };

/** Cache-Control for everything the paths below don't name. */
export const DEFAULT_CACHE = "no-cache";

/** Cache-Control by path, the same as docker/nginx.conf. */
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
export function headersFile() {
  const rule = (path, lines) =>
    [path, ...lines.map((line) => `  ${line}`)].join("\n");
  return (
    [
      rule("/*", [
        ...Object.entries(ALL_HEADERS).map(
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

function main() {
  if (!existsSync("dist/index.html")) {
    throw new Error("No dist/index.html: run `npm run build` first");
  }
  const files = buildFiles({
    commit: process.env.GIT_SHA,
    release: process.env.APP_RELEASE,
    environment: process.env.APP_ENVIRONMENT,
    built: new Date(),
  });
  writeFileSync("dist/version.json", JSON.stringify(files.version) + "\n");
  writeFileSync("dist/release.json", JSON.stringify(files.release) + "\n");
  writeFileSync("dist/_headers", headersFile());
  console.log("Wrote version.json, release.json and _headers to dist/");
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  try {
    main();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
