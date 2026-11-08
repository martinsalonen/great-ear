import { describe, expect, it } from "vitest";
import { buildLabel, parseBuildInfo } from "./buildInfo";

const version = {
  commit: "e61a10e5f9d9e5c5c3a15e63b9a14b606aaef58d",
  built: "2026-11-08T21:53:02Z",
};

describe("parseBuildInfo", () => {
  it("reads both files", () => {
    expect(
      parseBuildInfo(version, { release: "v0.5.0", environment: "production" }),
    ).toEqual({
      commit: version.commit,
      built: version.built,
      release: "v0.5.0",
      environment: "production",
    });
  });

  it("leaves out values of the wrong shape", () => {
    expect(
      parseBuildInfo(
        { commit: "<script>", built: "yesterday" },
        { release: "latest", environment: "laptop" },
      ),
    ).toEqual({});
  });

  it("leaves out empty values, as an image run without deploy.sh has", () => {
    expect(parseBuildInfo(version, { release: "", environment: "" })).toEqual({
      commit: version.commit,
      built: version.built,
    });
  });

  it("copes with missing files and non-objects", () => {
    expect(parseBuildInfo(undefined, undefined)).toEqual({});
    expect(parseBuildInfo(null, "text")).toEqual({});
    expect(parseBuildInfo({ commit: 42 }, [])).toEqual({});
  });
});

describe("buildLabel", () => {
  it("shows the version and date on production", () => {
    expect(
      buildLabel(
        parseBuildInfo(version, {
          release: "v0.5.0",
          environment: "production",
        }),
      ),
    ).toBe("v0.5.0 · built 8 Nov 2026");
  });

  it("shows staging with the commit, before there's a version", () => {
    expect(
      buildLabel(
        parseBuildInfo(version, {
          release: "sha-e61a10e",
          environment: "staging",
        }),
      ),
    ).toBe("Staging · built 8 Nov 2026 · e61a10e");
  });

  it("shows a released version deployed to staging", () => {
    expect(
      buildLabel(
        parseBuildInfo(version, { release: "v0.5.0", environment: "staging" }),
      ),
    ).toBe("v0.5.0 · Staging · built 8 Nov 2026");
  });

  it("shows the date and commit without a release, e.g. in CI", () => {
    expect(buildLabel(parseBuildInfo(version, undefined))).toBe(
      "built 8 Nov 2026 · e61a10e",
    );
  });

  it("dates the build in UTC", () => {
    expect(buildLabel({ built: "2026-11-08T23:30:00Z" })).toBe(
      "built 8 Nov 2026",
    );
    expect(buildLabel({ built: "2026-11-09T00:30:00+02:00" })).toBe(
      "built 8 Nov 2026",
    );
  });

  it("says when it's a development build", () => {
    expect(buildLabel({})).toBe("Development build");
  });
});
