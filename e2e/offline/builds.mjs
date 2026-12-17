// Prepares the builds the offline tests use, before any test runs
// (playwright.config.ts, globalSetup). Each is made the way a deploy makes
// it: `vite build`, then scripts/hosting-files.mjs. They're in node_modules,
// so no other tool looks at them.

import { execFileSync } from "node:child_process";
import {
  cpSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

const ROOT = "node_modules/.cache/offline-builds";

const node = (args, env) =>
  execFileSync(process.execPath, args, {
    env: { ...process.env, ...env },
    stdio: ["ignore", "pipe", "inherit"],
  });

const vite = (name, OFFLINE) =>
  node(
    [
      "node_modules/vite/bin/vite.js",
      "build",
      "--outDir",
      join(ROOT, name),
      "--emptyOutDir",
    ],
    { OFFLINE },
  );

const deployable = (name, env) =>
  node(["scripts/hosting-files.mjs", join(ROOT, name)], {
    OFFLINE: "on",
    APP_ENVIRONMENT: "production",
    ...env,
  });

const copy = (from, to) =>
  cpSync(join(ROOT, from), join(ROOT, to), { recursive: true });

const V1 = { GIT_SHA: "1".repeat(40), APP_RELEASE: "v1.0.0" };

export default function prepare() {
  // Only the offline tests use these builds. CI's chromium shards skip them.
  if (process.env.SKIP_OFFLINE_BUILDS === "1") return;
  rmSync(ROOT, { recursive: true, force: true });
  // For a local upgrade check, start with a real build from before #24.
  if (process.env.HASH_BUILD_DIR) {
    cpSync(process.env.HASH_BUILD_DIR, join(ROOT, "hash"), { recursive: true });
  }
  vite("v1", "on");
  for (const name of ["v1-rebuilt", "v2", "staging"]) copy("v1", name);

  // A later version, as after any change: a script's name has its content's
  // fingerprint, so the changed ones and those that name them get new names.
  // Were one to keep its name, a page could get v1's from the browser's cache,
  // which would then start v1's app in it too.
  const assets = join(ROOT, "v2/assets");
  const scripts = readdirSync(assets).filter((f) => f.endsWith(".js"));
  const renamed = new Map(
    scripts.map((f) => [f, f.replace(/-.{8}\.js$/, "-version2.js")]),
  );
  for (const [from, to] of renamed) {
    if (from === to) throw new Error(`can't rename ${from}`);
    renameSync(join(assets, from), join(assets, to));
  }
  for (const path of [
    join(ROOT, "v2/index.html"),
    ...[...renamed.values()].map((f) => join(assets, f)),
  ]) {
    let text = readFileSync(path, "utf8");
    for (const [from, to] of renamed) text = text.replaceAll(from, to);
    writeFileSync(path, text);
  }

  deployable("v1", V1);
  deployable("v2", { GIT_SHA: "2".repeat(40), APP_RELEASE: "v2.0.0" });
  deployable("staging", {
    GIT_SHA: "3".repeat(40),
    APP_RELEASE: `sha-${"3".repeat(40)}`,
    APP_ENVIRONMENT: "staging",
  });

  // Offline use switched off: the version to go back to.
  vite("off", "off");
  deployable("off", {
    OFFLINE: "off",
    GIT_SHA: "4".repeat(40),
    APP_RELEASE: "v4.0.0",
  });

  // The same commit and version as v1, built again: only the build time
  // differs, which is in whole seconds.
  const version = (name) =>
    readFileSync(join(ROOT, name, "version.json"), "utf8");
  do deployable("v1-rebuilt", V1);
  while (version("v1-rebuilt") === version("v1"));
}
