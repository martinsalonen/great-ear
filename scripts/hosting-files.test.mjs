import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { HOSTING_HEADERS, SECURITY_HEADERS } from "../src/securityHeaders.ts";
import {
  buildFiles,
  filesInWorker,
  headersFile,
  integrityOf,
  listFiles,
  redirectsFile,
  workerFile,
} from "./hosting-files.mjs";

/** The file's rules: each path with its lines, in order. */
function rules(text) {
  return new Map(
    text
      .trim()
      .split("\n\n")
      .map((block) => {
        const [path, ...lines] = block.split("\n");
        return [path, lines.map((line) => line.trim())];
      }),
  );
}

it("serves the app at exactly its eight other paths, without redirecting", () => {
  expect(redirectsFile().trim().split("\n").sort()).toEqual([
    "/about / 200",
    "/about/ / 200",
    "/changes / 200",
    "/changes/ / 200",
    "/chords / 200",
    "/chords/ / 200",
    "/degrees / 200",
    "/degrees/ / 200",
    "/intervals / 200",
    "/intervals/ / 200",
    "/melodies / 200",
    "/melodies/ / 200",
    "/musical-memory / 200",
    "/musical-memory/ / 200",
    "/progressions / 200",
    "/progressions/ / 200",
  ]);
});

describe("the _headers file", () => {
  const found = rules(headersFile("production"));

  it("sends every security header on every path", () => {
    for (const [name, value] of Object.entries({
      ...SECURITY_HEADERS,
      ...HOSTING_HEADERS,
    })) {
      expect(found.get("/*")).toContain(`${name}: ${value}`);
    }
    expect(found.get("/*")).toContain("Referrer-Policy: same-origin");
  });

  it("keeps only staging out of search results", () => {
    const staging = headersFile("staging");
    expect(rules(staging).get("/*")).toContain(
      "X-Robots-Tag: noindex, nofollow",
    );
    // That line is the only difference between the two.
    expect(staging.replace("  X-Robots-Tag: noindex, nofollow\n", "")).toBe(
      headersFile("production"),
    );
    expect(headersFile("production")).not.toMatch(/robots|noindex/i);
  });

  it("caches hashed files for a year, and has browsers check the rest again", () => {
    const ours = Object.fromEntries(
      [...found].map(([path, lines]) => [
        path,
        lines
          .find((line) => line.startsWith("Cache-Control: "))
          ?.slice("Cache-Control: ".length),
      ]),
    );
    expect(ours).toEqual({
      "/*": "no-cache",
      "/assets/*": "public, max-age=31536000, immutable",
      "/version.json": "no-store",
      "/release.json": "no-store",
    });
  });

  it("removes the general Cache-Control before setting another", () => {
    for (const [path, lines] of found) {
      if (path === "/*") continue;
      expect(lines[0], path).toBe("! Cache-Control");
    }
  });

  it("stays within Cloudflare's limit of 2,000 characters a line", () => {
    for (const line of headersFile("staging").split("\n")) {
      expect(line.length).toBeLessThanOrEqual(2000);
    }
  });
});

describe("version.json and release.json", () => {
  const commit = "0123456789abcdef0123456789abcdef01234567";
  const built = new Date("2026-12-12T10:20:30.456Z");
  const staging = {
    commit,
    built,
    release: `sha-${commit}`,
    environment: "staging",
  };

  it("name the commit, build time, release and environment", () => {
    expect(buildFiles(staging)).toEqual({
      version: { commit, built: "2026-12-12T10:20:30Z" },
      release: { release: `sha-${commit}`, environment: "staging" },
    });
    expect(
      buildFiles({ ...staging, release: "v1.2.3", environment: "production" })
        .release,
    ).toEqual({ release: "v1.2.3", environment: "production" });
  });

  it.each([
    ["a missing commit", { commit: undefined }],
    ["a short commit", { commit: "0123456" }],
    ["another commit's release", { release: `sha-${"f".repeat(40)}` }],
    ["a version without its v", { release: "1.2.3" }],
    ["an unknown environment", { environment: "test" }],
  ])("refuse %s", (_, change) => {
    expect(() => buildFiles({ ...staging, ...change })).toThrow(/must be/);
  });
});

describe("sw.js", () => {
  let dir;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "hosting-files-"));
    mkdirSync(join(dir, "assets"));
    for (const [name, text] of [
      ["index.html", "page"],
      ["assets/index-1.js", "code"],
      ["social-preview.png", "banner"],
      ["version.json", "{}"],
      ["_headers", "headers"],
      ["_redirects", "rules"],
      ["sw.js", "an older one"],
    ]) {
      writeFileSync(join(dir, name), text);
    }
  });
  afterEach(() => rmSync(dir, { recursive: true }));

  it("lists the app files by public address, leaving out the social preview", () => {
    expect(listFiles(dir)).toEqual([
      { url: "/", integrity: integrityOf("page") },
      { url: "/assets/index-1.js", integrity: integrityOf("code") },
      { url: "/version.json", integrity: integrityOf("{}") },
    ]);
  });

  it("writes fingerprints the way browsers do", () => {
    // The SHA-256 of "hello", in base64.
    expect(integrityOf("hello")).toBe(
      "sha256-LPJNul+wow4m6DsqxbninhsWHlwfp0JecwQzYpOLmCQ=",
    );
  });

  it("holds the list with offline use on", () => {
    const files = listFiles(dir);
    const text = workerFile(files, true);
    expect(filesInWorker(text)).toEqual(files);
    expect(text).not.toContain("__BUILD__");
  });

  it("gets a store of its own for each build, even of one commit", () => {
    const store = () =>
      /"store":"([^"]+)"/.exec(workerFile(listFiles(dir), true))[1];
    const first = store();
    expect(first).toMatch(/^great-ear-[0-9a-f]{32}$/);
    expect(store()).toBe(first);
    writeFileSync(join(dir, "version.json"), '{"built":"later"}');
    expect(store()).not.toBe(first);
  });

  it("removes the worker with offline use off, rather than being missing", () => {
    const text = workerFile(listFiles(dir), false);
    expect(filesInWorker(text)).toBeNull();
    expect(text).toContain("registration.unregister()");
    expect(text).not.toContain('addEventListener("fetch"');
    // Taking over in the middle of a page load left the page blank.
    expect(text).not.toContain("skipWaiting()");
  });
});
