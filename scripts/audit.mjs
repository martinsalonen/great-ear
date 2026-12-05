#!/usr/bin/env node
// Checks the installed packages for known vulnerabilities, like
// `npm audit --audit-level=high`, but lets through the high or critical
// advisories listed in ACCEPTED below, each with its reason (#188).
//
// CI's audit job runs it (.github/workflows/ci.yml). It fails (exit 1) on any
// high or critical advisory that isn't listed, and when npm audit can't give
// an answer, such as when the registry doesn't respond. Advisories below high
// never fail it; the accepted ones of those are in docs/decisions.md too.
//
// Run it locally with: node scripts/audit.mjs

import { execFile } from "node:child_process";
import { pathToFileURL } from "node:url";

/**
 * High or critical advisories accepted until a fix can be taken, by their
 * GitHub advisory ID. Each has an entry in docs/decisions.md. Remove one as
 * soon as the fix is in: the script warns when a listed advisory no longer
 * turns up.
 */
export const ACCEPTED = [
  {
    id: "GHSA-ghv9-86vm-4v8m",
    accepted: "2026-12-01",
    reason:
      "cross-spawn command injection on Windows only; here only through " +
      "ESLint. Take 7.1.2 or newer from 2026-12-13, when it's 14 days old",
  },
  {
    id: "GHSA-m6qr-m48x-3xhh",
    accepted: "2026-12-05",
    reason:
      "cross-spawn argument injection on Windows only; here only through " +
      "ESLint. Take 7.1.2 or newer from 2026-12-13, when it's 14 days old",
  },
  {
    id: "GHSA-w3gc-668g-rf8f",
    accepted: "2026-12-05",
    reason:
      "cross-spawn command injection on Windows only; here only through " +
      "ESLint. Take 7.1.2 or newer from 2026-12-13, when it's 14 days old",
  },
];

const BLOCKING = new Set(["high", "critical"]);

/**
 * The advisories in an `npm audit --json` report, each once: its ID, title,
 * severity and the packages it's in. A package that's only affected through
 * another names that package instead of an advisory, so it adds none.
 */
export function advisories(report) {
  if (report === null || typeof report !== "object") {
    throw new Error("npm audit gave no report");
  }
  if (report.error) {
    throw new Error(
      `npm audit failed, perhaps the registry didn't answer (re-run the job): ${JSON.stringify(report.error)}`,
    );
  }
  if (typeof report.vulnerabilities !== "object") {
    throw new Error("npm audit's report has no vulnerabilities list");
  }
  const found = new Map();
  for (const vulnerability of Object.values(report.vulnerabilities)) {
    for (const via of vulnerability.via ?? []) {
      if (typeof via !== "object") continue;
      const id = /GHSA-[\w-]+$/.exec(via.url ?? "")?.[0] ?? `npm-${via.source}`;
      const advisory = found.get(id) ?? {
        id,
        title: via.title,
        severity: via.severity,
        packages: new Set(),
      };
      advisory.packages.add(via.name);
      found.set(id, advisory);
    }
  }
  return [...found.values()];
}

/**
 * What the report means for CI: the high or critical advisories that fail
 * it, those let through, and listed ones that didn't turn up.
 */
export function judge(report, accepted = ACCEPTED) {
  const all = advisories(report);
  const listed = new Map(accepted.map((entry) => [entry.id, entry]));
  const serious = all.filter((advisory) => BLOCKING.has(advisory.severity));
  return {
    blocking: serious.filter((advisory) => !listed.has(advisory.id)),
    allowed: serious
      .filter((advisory) => listed.has(advisory.id))
      .map((advisory) => ({ ...advisory, entry: listed.get(advisory.id) })),
    gone: accepted.filter((entry) => !all.some((a) => a.id === entry.id)),
    below: all.filter((advisory) => !BLOCKING.has(advisory.severity)),
  };
}

/** Runs `npm audit --json`, which exits 1 whenever it finds anything. */
function runAudit() {
  return new Promise((resolve, reject) => {
    execFile(
      "npm",
      ["audit", "--json"],
      { maxBuffer: 64 * 1024 * 1024 },
      (error, stdout, stderr) => {
        try {
          resolve(JSON.parse(stdout));
        } catch {
          reject(
            new Error(
              `npm audit gave no JSON (${error?.message ?? "no error"}): ${stderr}`,
            ),
          );
        }
      },
    );
  });
}

const describe = (advisory) =>
  `${advisory.id} (${advisory.severity}) in ${[...advisory.packages].join(", ")}: ${advisory.title}`;

async function main() {
  const { blocking, allowed, gone, below } = judge(await runAudit());
  for (const advisory of below)
    console.log(`Below high: ${describe(advisory)}`);
  for (const advisory of allowed) {
    console.log(`Accepted: ${describe(advisory)}`);
    console.log(`  since ${advisory.entry.accepted}: ${advisory.entry.reason}`);
  }
  for (const entry of gone) {
    console.log(
      `::warning::${entry.id} is accepted in scripts/audit.mjs but no longer found; remove it there and in docs/decisions.md.`,
    );
  }
  if (blocking.length > 0) {
    for (const advisory of blocking) {
      console.log(`::error::Not accepted: ${describe(advisory)}`);
    }
    process.exitCode = 1;
    return;
  }
  console.log("No high or critical advisories, apart from those accepted.");
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((error) => {
    console.log(`::error::${error.message}`);
    process.exitCode = 1;
  });
}
