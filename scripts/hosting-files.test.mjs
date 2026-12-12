import { describe, expect, it } from "vitest";
import nginxConf from "../docker/nginx.conf?raw";
import { HOSTING_HEADERS, SECURITY_HEADERS } from "../src/securityHeaders.ts";
import { buildFiles, headersFile } from "./hosting-files.mjs";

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

describe("the _headers file", () => {
  const found = rules(headersFile());

  it("sends every security header on every path", () => {
    for (const [name, value] of Object.entries({
      ...SECURITY_HEADERS,
      ...HOSTING_HEADERS,
    })) {
      expect(found.get("/*")).toContain(`${name}: ${value}`);
    }
    expect(found.get("/*")).toContain("Referrer-Policy: same-origin");
    expect(found.get("/*")).toContain("X-Robots-Tag: noindex, nofollow");
  });

  it("caches each path as nginx does", () => {
    const nginx = Object.fromEntries(
      [
        ...nginxConf.matchAll(
          /location\s+(?:=\s+)?(\S+)\s*\{[^}]*?add_header Cache-Control "([^"]*)"/g,
        ),
      ].map(([, path, value]) => [
        path.endsWith("/") ? `${path}*` : path,
        value,
      ]),
    );
    const ours = Object.fromEntries(
      [...found].map(([path, lines]) => [
        path,
        lines
          .find((line) => line.startsWith("Cache-Control: "))
          ?.slice("Cache-Control: ".length),
      ]),
    );
    expect(ours).toEqual(nginx);
    expect(ours["/release.json"]).toBe("no-store");
  });

  it("removes the general Cache-Control before setting another", () => {
    for (const [path, lines] of found) {
      if (path === "/*") continue;
      expect(lines[0], path).toBe("! Cache-Control");
    }
  });

  it("stays within Cloudflare's limit of 2,000 characters a line", () => {
    for (const line of headersFile().split("\n")) {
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
