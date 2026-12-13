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
  rmSync(ROOT, { recursive: true, force: true });
  vite("v1", "on");
  for (const name of ["v1-rebuilt", "v2", "staging"]) copy("v1", name);

  // A later version, with a script of another name, as after any change.
  const assets = join(ROOT, "v2/assets");
  const script = readdirSync(assets).find((f) => /^index-.*\.js$/.test(f));
  renameSync(join(assets, script), join(assets, "index-version2.js"));
  for (const path of [
    join(ROOT, "v2/index.html"),
    ...readdirSync(assets)
      .filter((f) => f.endsWith(".js"))
      .map((f) => join(assets, f)),
  ]) {
    const text = readFileSync(path, "utf8");
    writeFileSync(path, text.replaceAll(script, "index-version2.js"));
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
