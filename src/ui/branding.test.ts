import { describe, expect, it } from "vitest";
import faviconSvg from "../../public/favicon.svg?raw";
import stagingIconSvg from "../../public/icon-staging.svg?raw";
import iconSvg from "../../public/icon.svg?raw";
import manifest from "../../public/manifest.json";
import stagingManifest from "../../public/manifest-staging.json";
import { PRODUCTION_BRANDING, STAGING_BRANDING, brandingFor } from "./branding";

describe("brandingFor", () => {
  it("is staging's only on staging", () => {
    expect(brandingFor("staging")).toBe(STAGING_BRANDING);
    expect(brandingFor("production")).toBe(PRODUCTION_BRANDING);
    // The dev server and tests have no /release.json.
    expect(brandingFor(undefined)).toBe(PRODUCTION_BRANDING);
  });

  it("gives staging its own name and icons, everything else the same", () => {
    expect(stagingManifest.short_name).toBe(STAGING_BRANDING.appTitle);
    expect(stagingManifest.name).toBe("Great Ear (staging)");
    expect(manifest.short_name).toBe(PRODUCTION_BRANDING.appTitle);
    for (const icon of stagingManifest.icons) {
      expect(icon.src).toContain("-staging");
    }
    // Opens the same way, at the same place, with the same shortcut.
    for (const key of ["start_url", "scope", "display"] as const) {
      expect(stagingManifest[key]).toBe(manifest[key]);
    }
    expect(stagingManifest.shortcuts.map((s) => s.url)).toEqual(
      manifest.shortcuts.map((s) => s.url),
    );
  });
});

describe("the icons", () => {
  it("all have the same ear and note", () => {
    const shapes = (svg: string) => svg.match(/ d="[^"]+"/g);
    expect(shapes(iconSvg)).toHaveLength(3);
    expect(shapes(faviconSvg)).toEqual(shapes(iconSvg));
    expect(shapes(stagingIconSvg)).toEqual(shapes(iconSvg));
  });
});
