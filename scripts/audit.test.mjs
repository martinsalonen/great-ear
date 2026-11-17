// Tests for scripts/audit.mjs, the script CI's audit job runs instead of
// `npm audit --audit-level=high`. They feed it made-up `npm audit --json`
// reports, shaped like real ones, so a change to the script or to its list of
// accepted advisories can't quietly let a serious advisory through.

import { describe, expect, it } from "vitest";
import { ACCEPTED, advisories, judge } from "./audit.mjs";

/** One advisory, as npm lists it in the `via` of the package it's in. */
function advisory(name, id, severity, title = `${name} is vulnerable`) {
  return {
    source: 1000000,
    name,
    dependency: name,
    title,
    url: `https://github.com/advisories/${id}`,
    severity,
    range: "*",
  };
}

/**
 * A report with these packages. Each entry is either an advisory (the
 * package itself is affected) or a package name (it's only affected through
 * that package), the two kinds npm puts in `via`.
 */
function report(packages) {
  const vulnerabilities = {};
  for (const [name, { severity, via }] of Object.entries(packages)) {
    vulnerabilities[name] = { name, severity, isDirect: false, via };
  }
  return { auditReportVersion: 2, vulnerabilities, metadata: {} };
}

const picomatch = advisory(
  "picomatch",
  "GHSA-fc5q-39xc-vjpf",
  "high",
  "picomatch vulnerable to ReDoS through single-branch repeated extglobs",
);

/** Today's report, cut down: picomatch (high) and minimatch (moderate). */
const currentPackages = {
  picomatch: { severity: "high", via: [picomatch] },
  tinyglobby: { severity: "high", via: ["fdir", "picomatch"] },
  fdir: { severity: "high", via: ["picomatch"] },
  vite: { severity: "high", via: ["picomatch", "tinyglobby"] },
  minimatch: {
    severity: "moderate",
    via: [advisory("minimatch", "GHSA-g3hv-75wg-m249", "moderate")],
  },
  eslint: { severity: "moderate", via: ["minimatch"] },
};
const current = report(currentPackages);

const clean = report({});

/**
 * The tests' own list of accepted advisories, so they keep passing when the
 * real list in audit.mjs changes, such as when picomatch is fixed.
 */
const accepted = [
  {
    id: "GHSA-fc5q-39xc-vjpf",
    accepted: "2026-11-17",
    reason: "made up for the tests",
  },
];

const ids = (list) => list.map((item) => item.id);

describe("advisories", () => {
  it("takes each advisory once, by its GitHub advisory ID", () => {
    expect(ids(advisories(current))).toEqual([
      "GHSA-fc5q-39xc-vjpf",
      "GHSA-g3hv-75wg-m249",
    ]);
  });

  it("adds nothing for packages only affected through another", () => {
    const [found] = advisories(current);
    expect(found).toMatchObject({
      severity: "high",
      title: picomatch.title,
    });
    expect([...found.packages]).toEqual(["picomatch"]);
  });

  it("names every package an advisory is in", () => {
    const shared = advisory("one", "GHSA-aaaa-bbbb-cccc", "high");
    const found = advisories(
      report({
        one: { severity: "high", via: [shared] },
        two: { severity: "high", via: [{ ...shared, name: "two" }] },
      }),
    );
    expect(found).toHaveLength(1);
    expect([...found[0].packages]).toEqual(["one", "two"]);
  });

  it("falls back to npm's own number for an advisory without a GitHub ID", () => {
    const withoutUrl = advisory("old", "GHSA-xxxx-xxxx-xxxx", "high");
    delete withoutUrl.url;
    const found = advisories(
      report({ old: { severity: "high", via: [withoutUrl] } }),
    );
    expect(ids(found)).toEqual(["npm-1000000"]);
  });

  it("finds none in a clean report", () => {
    expect(advisories(clean)).toEqual([]);
  });

  // Failing closed: when npm can't say, the job must fail, not pass.
  it("fails when npm audit gave no report", () => {
    expect(() => advisories(null)).toThrow("no report");
    expect(() => advisories(undefined)).toThrow("no report");
    expect(() => advisories("not json")).toThrow("no report");
  });

  it("fails when npm audit reports an error, such as no answer from the registry", () => {
    const failed = {
      error: {
        code: "ENOAUDIT",
        summary: "Your configured registry does not support audit requests.",
      },
    };
    expect(() => advisories(failed)).toThrow("npm audit failed");
  });

  it("fails on a report without a vulnerabilities list", () => {
    expect(() => advisories({ auditReportVersion: 2 })).toThrow(
      "no vulnerabilities list",
    );
  });
});

describe("judge", () => {
  it("lets through an accepted advisory, with its entry", () => {
    const { blocking, allowed } = judge(current, accepted);
    expect(blocking).toEqual([]);
    expect(ids(allowed)).toEqual(["GHSA-fc5q-39xc-vjpf"]);
    expect(allowed[0].entry).toBe(accepted[0]);
  });

  it("fails on the same advisory when it isn't accepted", () => {
    const { blocking, allowed } = judge(current, []);
    expect(ids(blocking)).toEqual(["GHSA-fc5q-39xc-vjpf"]);
    expect(allowed).toEqual([]);
  });

  it("fails on a high or critical advisory that isn't on the list", () => {
    const withNew = report({
      ...currentPackages,
      lodash: {
        severity: "critical",
        via: [advisory("lodash", "GHSA-1111-2222-3333", "critical")],
      },
      left: {
        severity: "high",
        via: [advisory("left", "GHSA-4444-5555-6666", "high")],
      },
    });
    const { blocking, allowed } = judge(withNew, accepted);
    expect(ids(blocking)).toEqual([
      "GHSA-1111-2222-3333",
      "GHSA-4444-5555-6666",
    ]);
    expect(ids(allowed)).toEqual(["GHSA-fc5q-39xc-vjpf"]);
  });

  it("never fails on advisories below high, and lists them", () => {
    const { blocking, below } = judge(current, []);
    expect(ids(below)).toEqual(["GHSA-g3hv-75wg-m249"]);
    expect(ids(blocking)).not.toContain("GHSA-g3hv-75wg-m249");
    const lowOnly = report({
      a: {
        severity: "low",
        via: [advisory("a", "GHSA-aaaa-0000-0000", "low")],
      },
      b: {
        severity: "moderate",
        via: [advisory("b", "GHSA-bbbb-0000-0000", "moderate")],
      },
    });
    expect(judge(lowOnly, []).blocking).toEqual([]);
  });

  it("goes by the advisory's own severity, not the package's", () => {
    // npm rates a package by its worst advisory, including ones it only gets
    // through another package. A moderate advisory stays moderate.
    const mixed = report({
      both: {
        severity: "high",
        via: [advisory("both", "GHSA-cccc-0000-0000", "moderate"), "picomatch"],
      },
    });
    expect(judge(mixed, []).blocking).toEqual([]);
  });

  it("reports an accepted advisory that no longer turns up, to be removed", () => {
    const { blocking, allowed, gone } = judge(clean, accepted);
    expect(blocking).toEqual([]);
    expect(allowed).toEqual([]);
    expect(gone).toEqual(accepted);
  });

  it("doesn't report an accepted advisory as gone while it's still found", () => {
    expect(judge(current, accepted).gone).toEqual([]);
  });

  it("uses the list in audit.mjs unless given another", () => {
    // Holds whatever that list contains: in a clean report, all of it is gone.
    expect(judge(clean).gone).toEqual(ACCEPTED);
  });

  it("fails when npm audit gave no report, whatever is accepted", () => {
    expect(() => judge({ error: { code: "ETIMEDOUT" } }, accepted)).toThrow(
      "npm audit failed",
    );
  });
});

describe("ACCEPTED", () => {
  it("gives each entry a GitHub advisory ID, a date and a reason", () => {
    for (const entry of ACCEPTED) {
      expect(entry.id).toMatch(/^GHSA-[\w-]+$/);
      expect(entry.accepted).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(entry.reason.length).toBeGreaterThan(20);
    }
  });

  it("lists each advisory once", () => {
    const listed = ACCEPTED.map((entry) => entry.id);
    expect(new Set(listed).size).toBe(listed.length);
  });
});
