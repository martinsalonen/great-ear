import { describe, expect, it } from "vitest";
import { metricsAsOf, metricsRows, parseMetrics } from "./metrics";

/**
 * What scripts/metrics.mjs printed on 8 Nov 2026, without `claudeShare`,
 * which it no longer works out.
 */
const sample = {
  version: 1,
  generated: "2026-11-08T22:47:21.113Z",
  firstCommit: "2026-11-06T14:36:21+02:00",
  commits: 61,
  releases: 8,
  pullRequests: 61,
  claudeIssues: 4,
  requiredChecks: 7,
  ciMinutes: 1.5,
  cdMinutes: 2.1,
  unitTests: 124,
  coreCoverage: 100,
  browserTests: 14,
  appKb: 145,
  samplesMb: 1.2,
  typescriptLines: 3473,
  runtimeLibraries: 4,
  decisions: 39,
  securityIncidents: 3,
  nearMisses: 1,
  openIncidents: 0,
};

describe("parseMetrics", () => {
  it("keeps every number and date of the expected shape", () => {
    const { version, ...expected } = sample;
    expect(version).toBe(1);
    expect(parseMetrics(sample)).toEqual(expected);
  });

  it("drops values of the wrong shape", () => {
    expect(
      parseMetrics({
        commits: 10,
        releases: -1,
        unitTests: "124",
        appKb: Number.POSITIVE_INFINITY,
        generated: "yesterday",
        decisions: null,
      }),
    ).toEqual({ commits: 10 });
  });

  it("drops Claude's share, which older builds' files still have", () => {
    expect(parseMetrics({ commits: 61, claudeShare: 97 })).toEqual({
      commits: 61,
    });
  });

  it("returns null without any numbers", () => {
    expect(parseMetrics(undefined)).toBeNull();
    expect(parseMetrics("text")).toBeNull();
    expect(parseMetrics({ generated: sample.generated })).toBeNull();
  });
});

describe("metricsRows", () => {
  it("lays out every figure", () => {
    const metrics = parseMetrics(sample);
    expect(metrics).not.toBeNull();
    expect(metricsRows(metrics ?? {})).toEqual([
      {
        label: "Project",
        lines: ["2 days old · 61 commits · 61 pull requests · 8 releases"],
      },
      {
        label: "Teamwork",
        lines: ["4 issues planned with @claude"],
      },
      {
        label: "Quality",
        lines: [
          "124 unit tests · 14 browser tests · 7 required checks",
          "100% test coverage of the logic",
        ],
      },
      {
        label: "Speed",
        lines: [
          "about 2 min of checks per pull request",
          "about 2 min from merge to the test copy",
        ],
      },
      {
        label: "Size",
        lines: [
          "3,473 lines of TypeScript · 4 runtime libraries",
          "app 145 kB to download, plus 1.2 MB of piano samples",
        ],
      },
      {
        label: "Security",
        lines: [
          "3 security incidents recorded, 1 of them a near miss, all fixed",
        ],
      },
      { label: "Decisions", lines: ["39 written down, with reasons"] },
    ]);
  });

  it("counts security incidents in plain words", () => {
    const security = (m: Parameters<typeof metricsRows>[0]) =>
      metricsRows(m).find((row) => row.label === "Security")?.lines;
    expect(security({ securityIncidents: 0 })).toEqual([
      "No security incidents recorded",
    ]);
    expect(
      security({ securityIncidents: 1, nearMisses: 0, openIncidents: 1 }),
    ).toEqual(["1 security incident recorded, 1 still open"]);
    expect(
      security({ securityIncidents: 4, nearMisses: 2, openIncidents: 0 }),
    ).toEqual([
      "4 security incidents recorded, 2 of them near misses, all fixed",
    ]);
    expect(security({ commits: 3 })).toBeUndefined();
  });

  it("leaves out what's missing, and rows with nothing left", () => {
    expect(metricsRows({ commits: 1, unitTests: 5, appKb: 80 })).toEqual([
      { label: "Project", lines: ["1 commit"] },
      { label: "Quality", lines: ["5 unit tests"] },
      { label: "Size", lines: ["app 80 kB to download"] },
    ]);
  });

  it("says a young project is under a day old, and quick runs are quick", () => {
    expect(
      metricsRows({
        firstCommit: "2026-11-08T10:00:00Z",
        generated: "2026-11-08T20:00:00Z",
        ciMinutes: 0.6,
      }),
    ).toEqual([
      { label: "Project", lines: ["under a day old"] },
      { label: "Speed", lines: ["under a minute of checks per pull request"] },
    ]);
  });
});

describe("metricsAsOf", () => {
  it("dates the numbers by the build, in UTC", () => {
    expect(metricsAsOf({ generated: sample.generated })).toBe(
      "As of the build on 8 Nov 2026",
    );
    expect(metricsAsOf({ commits: 1 })).toBeNull();
  });
});

describe("counts from before going public", () => {
  const project = (m: Parameters<typeof metricsRows>[0]) =>
    metricsRows(m).find((row) => row.label === "Project")?.lines;
  const teamwork = (m: Parameters<typeof metricsRows>[0]) =>
    metricsRows(m).find((row) => row.label === "Teamwork")?.lines;

  it("keeps the figures from the private repository", () => {
    expect(
      parseMetrics({
        pullRequests: 184,
        pullRequestsBeforePublic: 178,
        claudeIssues: 11,
        claudeIssuesBeforePublic: 11,
      }),
    ).toEqual({
      pullRequests: 184,
      pullRequestsBeforePublic: 178,
      claudeIssues: 11,
      claudeIssuesBeforePublic: 11,
    });
  });

  it("says how many came before, or that all did", () => {
    const m = {
      pullRequests: 1184,
      pullRequestsBeforePublic: 178,
      claudeIssues: 11,
      claudeIssuesBeforePublic: 11,
    };
    expect(project(m)).toEqual([
      "1,184 pull requests (178 before going public)",
    ]);
    expect(teamwork(m)).toEqual([
      "11 issues planned with @claude (all before going public)",
    ]);
  });

  it("shows just the count when the earlier figure doesn't fit", () => {
    expect(project({ pullRequests: 5, pullRequestsBeforePublic: 178 })).toEqual(
      ["5 pull requests"],
    );
    expect(project({ pullRequests: 5, pullRequestsBeforePublic: 0 })).toEqual([
      "5 pull requests",
    ]);
    expect(teamwork({ claudeIssuesBeforePublic: 11 })).toBeUndefined();
  });
});
