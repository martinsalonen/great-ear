import { describe, expect, it } from "vitest";
import nginxConf from "../docker/nginx.conf?raw";
import { CONTENT_SECURITY_POLICY, SECURITY_HEADERS } from "./securityHeaders";

/** Each `location` block in nginx.conf, with the headers it adds. */
function locations(conf: string) {
  return [...conf.matchAll(/location\s+([^{]+?)\s*\{([^}]*)\}/g)].map(
    ([, path, body]) => ({
      path,
      headers: Object.fromEntries(
        [
          ...(body ?? "").matchAll(/add_header\s+(\S+)\s+"([^"]*)"\s+always;/g),
        ].map(([, name, value]) => [name, value]),
      ),
    }),
  );
}

describe("security headers", () => {
  it("are sent by every nginx location, exactly as in securityHeaders.ts", () => {
    const found = locations(nginxConf);
    // /, /assets/, /version.json and /release.json.
    expect(found.length).toBeGreaterThanOrEqual(4);
    for (const { path, headers } of found) {
      for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
        expect(headers[name], `${name} in location ${path}`).toBe(value);
      }
    }
  });

  it("allow nothing but the app's own server, and Tone's blob: worker", () => {
    const sources = CONTENT_SECURITY_POLICY.split("; ").flatMap((d) =>
      d.split(" ").slice(1),
    );
    expect(new Set(sources)).toEqual(new Set(["'self'", "'none'", "blob:"]));
    expect(CONTENT_SECURITY_POLICY).not.toContain("unsafe");
    expect(CONTENT_SECURITY_POLICY).toContain("frame-ancestors 'none'");
  });
});
