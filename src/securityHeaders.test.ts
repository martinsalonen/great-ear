import { describe, expect, it } from "vitest";
import { CONTENT_SECURITY_POLICY } from "./securityHeaders";

describe("security headers", () => {
  it("allow nothing but the app's own server, and Tone's blob: worker", () => {
    const sources = CONTENT_SECURITY_POLICY.split("; ").flatMap((d) =>
      d.split(" ").slice(1),
    );
    expect(new Set(sources)).toEqual(new Set(["'self'", "'none'", "blob:"]));
    expect(CONTENT_SECURITY_POLICY).not.toContain("unsafe");
    expect(CONTENT_SECURITY_POLICY).toContain("frame-ancestors 'none'");
  });
});
