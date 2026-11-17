// Tests for scripts/audit.mjs, the script CI's audit job runs instead of
// `npm audit --audit-level=high`. They feed it made-up `npm audit --json`
// reports, shaped like real ones, so a change to the script or to its list of
// accepted advisories can't quietly let a serious advisory through.
//
// They check what the script decides, not how: whether it fails, and which
// advisories it blocks or lets through. The last group runs the script the
// way CI does and checks its exit code, which is what turns the job red.

import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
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

/** The IDs in a list, sorted: the order the script finds them in doesn't matter. */
const ids = (list) => list.map((item) => item.id).sort();

/** The packages an advisory names, sorted. */
const packagesOf = (found) => [...found.packages].sort();

describe("advisories", () => {
  it("takes each advisory once, by its GitHub advisory ID", () => {
    expect(ids(advisories(current))).toEqual([
      "GHSA-fc5q-39xc-vjpf",
      "GHSA-g3hv-75wg-m249",
    ]);
  });

  it("adds nothing for packages only affected through another", () => {
    const found = advisories(current).find(
      (item) => item.id === "GHSA-fc5q-39xc-vjpf",
    );
    expect(found).toMatchObject({
      severity: "high",
      title: picomatch.title,
    });
    expect(packagesOf(found)).toEqual(["picomatch"]);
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
    expect(packagesOf(found[0])).toEqual(["one", "two"]);
  });

  it("still counts an advisory without a GitHub ID", () => {
    const withoutUrl = advisory("old", "GHSA-xxxx-xxxx-xxxx", "high");
    delete withoutUrl.url;
    const found = advisories(
      report({ old: { severity: "high", via: [withoutUrl] } }),
    );
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({
      severity: "high",
      title: withoutUrl.title,
    });
  });

  it("tells apart advisories without a GitHub ID by npm's own number", () => {
    // Its format is up to the script; what matters is that each such advisory
    // gets an ID of its own, and keeps it in every package it's in.
    const withoutUrl = (name, source) => {
      const found = {
        ...advisory(name, "GHSA-xxxx-xxxx-xxxx", "high"),
        source,
      };
      delete found.url;
      return found;
    };
    const found = advisories(
      report({
        one: { severity: "high", via: [withoutUrl("one", 1)] },
        two: { severity: "high", via: [withoutUrl("two", 2)] },
        also: { severity: "high", via: [withoutUrl("also", 1)] },
      }),
    );
    expect(found).toHaveLength(2);
    expect(found.every((item) => typeof item.id === "string" && item.id)).toBe(
      true,
    );
    const first = found.find((item) => item.packages.has("one"));
    expect(packagesOf(first)).toEqual(["also", "one"]);
  });

  it("finds none in a clean report", () => {
    expect(advisories(clean)).toEqual([]);
  });

  // Failing closed: when npm can't say, the job must fail, not pass.
  it("fails when npm audit gave no report", () => {
    expect(() => advisories(null)).toThrow();
    expect(() => advisories(undefined)).toThrow();
    expect(() => advisories("not json")).toThrow();
  });

  it("fails when npm audit reports an error, such as no answer from the registry", () => {
    const failed = {
      error: {
        code: "ENOAUDIT",
        summary: "Your configured registry does not support audit requests.",
      },
    };
    expect(() => advisories(failed)).toThrow();
  });

  it("fails on a report without a vulnerabilities list", () => {
    expect(() => advisories({ auditReportVersion: 2 })).toThrow();
  });
});

describe("judge", () => {
  it("lets through an accepted advisory, with its entry", () => {
    const { blocking, allowed } = judge(current, accepted);
    expect(blocking).toEqual([]);
    expect(ids(allowed)).toEqual(["GHSA-fc5q-39xc-vjpf"]);
    expect(allowed[0].entry).toEqual(accepted[0]);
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
    expect(() => judge({ error: { code: "ETIMEDOUT" } }, accepted)).toThrow();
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

// The whole script, as CI's audit job runs it: `node scripts/audit.mjs`. A
// stand-in `npm`, put first on PATH, prints the test's report and exits 1, as
// npm audit does whenever it finds anything.
describe("running the script", () => {
  const script = fileURLToPath(new URL("./audit.mjs", import.meta.url));
  // Each run starts Node, which can take seconds on the shared CI runner, where
  // tests run about ten times slower than locally (#186).
  const RUN_TIMEOUT = 20_000;
  let dir;
  let runs = 0;

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "audit-test-"));
    writeFileSync(
      join(dir, "npm"),
      '#!/bin/sh\ncat "$FAKE_NPM_OUTPUT"\nexit 1\n',
      { mode: 0o755 },
    );
  });

  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  /** Runs the script with npm printing `output`: its exit code and output. */
  function run(output) {
    const file = join(dir, `output-${(runs += 1)}`);
    writeFileSync(
      file,
      typeof output === "string" ? output : JSON.stringify(output),
    );
    const result = spawnSync(process.execPath, [script], {
      encoding: "utf8",
      env: {
        ...process.env,
        PATH: `${dir}${delimiter}${process.env.PATH}`,
        FAKE_NPM_OUTPUT: file,
      },
    });
    return { code: result.status, stdout: result.stdout };
  }

  it(
    "fails the job on a high or critical advisory that isn't accepted",
    () => {
      const { code, stdout } = run(
        report({
          lodash: {
            severity: "critical",
            via: [advisory("lodash", "GHSA-1111-2222-3333", "critical")],
          },
        }),
      );
      expect(code).toBe(1);
      expect(stdout).toContain("::error::");
      expect(stdout).toContain("GHSA-1111-2222-3333");
    },
    RUN_TIMEOUT,
  );

  it(
    "passes when every high or critical advisory found is accepted",
    () => {
      // A moderate advisory, which never blocks, and one package per entry
      // on the real list, so the test holds whatever that list contains.
      const packages = { minimatch: currentPackages.minimatch };
      ACCEPTED.forEach((entry, index) => {
        const name = `accepted-${index}`;
        packages[name] = {
          severity: "high",
          via: [advisory(name, entry.id, "high")],
        };
      });
      const { code, stdout } = run(report(packages));
      expect(code).toBe(0);
      expect(stdout).not.toContain("::error::");
    },
    RUN_TIMEOUT,
  );

  it(
    "passes a clean report, and warns about accepted advisories it didn't find",
    () => {
      const { code, stdout } = run(clean);
      expect(code).toBe(0);
      for (const entry of ACCEPTED) {
        expect(stdout).toContain(`::warning::${entry.id}`);
      }
    },
    RUN_TIMEOUT,
  );

  it(
    "fails the job when npm prints no report",
    () => {
      const { code, stdout } = run("npm error network request failed\n");
      expect(code).toBe(1);
      expect(stdout).toContain("::error::");
    },
    RUN_TIMEOUT,
  );

  it(
    "fails the job when npm reports an error",
    () => {
      const { code, stdout } = run({ error: { code: "ETIMEDOUT" } });
      expect(code).toBe(1);
      expect(stdout).toContain("::error::");
    },
    RUN_TIMEOUT,
  );
});
