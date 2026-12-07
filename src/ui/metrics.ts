import { buildDate } from "./buildInfo";

/**
 * The numbers in /metrics.json, which CD's metrics job works out on every
 * merge (scripts/metrics.mjs). Any of them can be missing.
 */
export interface Metrics {
  generated?: string;
  firstCommit?: string;
  commits?: number;
  pullRequests?: number;
  /** How many of them were in the private repository the project began in. */
  pullRequestsBeforePublic?: number;
  releases?: number;
  claudeIssues?: number;
  claudeIssuesBeforePublic?: number;
  unitTests?: number;
  browserTests?: number;
  requiredChecks?: number;
  coreCoverage?: number;
  ciMinutes?: number;
  cdMinutes?: number;
  typescriptLines?: number;
  runtimeLibraries?: number;
  appKb?: number;
  samplesMb?: number;
  decisions?: number;
  /** Entries in docs/security-incidents.md, near misses included. */
  securityIncidents?: number;
  nearMisses?: number;
  openIncidents?: number;
}

const NUMBERS = [
  "commits",
  "pullRequests",
  "pullRequestsBeforePublic",
  "releases",
  "claudeIssues",
  "claudeIssuesBeforePublic",
  "unitTests",
  "browserTests",
  "requiredChecks",
  "coreCoverage",
  "ciMinutes",
  "cdMinutes",
  "typescriptLines",
  "runtimeLibraries",
  "appKb",
  "samplesMb",
  "decisions",
  "securityIncidents",
  "nearMisses",
  "openIncidents",
] as const;

const DATES = ["generated", "firstCommit"] as const;

/**
 * Keeps only the values of the expected shape: numbers that are finite and
 * not negative, and dates that parse. Returns null if nothing is left.
 */
export function parseMetrics(data: unknown): Metrics | null {
  if (typeof data !== "object" || data === null) return null;
  const raw = data as Record<string, unknown>;
  const metrics: Metrics = {};
  for (const key of NUMBERS) {
    const value = raw[key];
    if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
      metrics[key] = value;
    }
  }
  if (!NUMBERS.some((key) => key in metrics)) return null;
  for (const key of DATES) {
    const value = raw[key];
    if (typeof value === "string" && !Number.isNaN(Date.parse(value))) {
      metrics[key] = value;
    }
  }
  return metrics;
}

/** One row of the card: a label, and one or more lines of figures. */
export interface MetricsRow {
  label: string;
  lines: string[];
}

const integer = new Intl.NumberFormat("en-GB");

/** "1 commit", "1,234 commits". */
function count(value: number | undefined, one: string, many: string) {
  if (value === undefined) return undefined;
  return `${integer.format(value)} ${value === 1 ? one : many}`;
}

/**
 * Adds how many of a count came from before the repository went public:
 * "184 pull requests (178 before going public)", or "(all before going
 * public)". Without a usable "before" figure, just the count.
 */
function withBefore(text: string | undefined, total?: number, before?: number) {
  if (text === undefined || total === undefined || before === undefined) {
    return text;
  }
  if (before > total || before === 0) return text;
  return before === total
    ? `${text} (all before going public)`
    : `${text} (${integer.format(before)} before going public)`;
}

/** "under a minute", "about 2 min". */
function duration(minutes: number) {
  return minutes < 1 ? "under a minute" : `about ${Math.round(minutes)} min`;
}

/** "3 days old", from the first commit to when the numbers were taken. */
function age(metrics: Metrics) {
  if (!metrics.firstCommit || !metrics.generated) return undefined;
  const days = Math.floor(
    (Date.parse(metrics.generated) - Date.parse(metrics.firstCommit)) /
      86_400_000,
  );
  if (days < 0) return undefined;
  return days === 0 ? "under a day old" : count(days, "day old", "days old");
}

/**
 * "3 security incidents recorded, 1 of them a near miss, all fixed", or
 * undefined without a count.
 */
function security(m: Metrics) {
  const total = m.securityIncidents;
  if (total === undefined) return undefined;
  if (total === 0) return "No security incidents recorded";
  let text = `${count(total, "security incident", "security incidents")} recorded`;
  const near = m.nearMisses ?? 0;
  if (near > 0) {
    text += `, ${near} of them ${near === 1 ? "a near miss" : "near misses"}`;
  }
  if (m.openIncidents === 0) text += ", all fixed";
  else if (m.openIncidents !== undefined) {
    text += `, ${m.openIncidents} still open`;
  }
  return text;
}

/** Joins the parts that are there with " · "; undefined if none are. */
function line(...parts: (string | undefined)[]) {
  const present = parts.filter((part): part is string => !!part);
  return present.length ? present.join(" · ") : undefined;
}

/**
 * The card's rows, leaving out any figure that's missing, and any row with
 * nothing left.
 */
export function metricsRows(m: Metrics): MetricsRow[] {
  const rows: { label: string; lines: (string | undefined)[] }[] = [
    {
      label: "Project",
      lines: [
        line(
          age(m),
          count(m.commits, "commit", "commits"),
          withBefore(
            count(m.pullRequests, "pull request", "pull requests"),
            m.pullRequests,
            m.pullRequestsBeforePublic,
          ),
          count(m.releases, "release", "releases"),
        ),
      ],
    },
    {
      label: "Teamwork",
      lines: [
        m.claudeIssues === undefined
          ? undefined
          : withBefore(
              `${count(m.claudeIssues, "issue", "issues")} planned with @claude`,
              m.claudeIssues,
              m.claudeIssuesBeforePublic,
            ),
      ],
    },
    {
      label: "Quality",
      lines: [
        line(
          count(m.unitTests, "unit test", "unit tests"),
          count(m.browserTests, "browser test", "browser tests"),
          count(m.requiredChecks, "required check", "required checks"),
        ),
        m.coreCoverage === undefined
          ? undefined
          : `${m.coreCoverage}% test coverage of the logic`,
      ],
    },
    {
      label: "Speed",
      lines: [
        m.ciMinutes === undefined
          ? undefined
          : `${duration(m.ciMinutes)} of checks per pull request`,
        m.cdMinutes === undefined
          ? undefined
          : `${duration(m.cdMinutes)} from merge to the test copy`,
      ],
    },
    {
      label: "Size",
      lines: [
        line(
          m.typescriptLines === undefined
            ? undefined
            : `${integer.format(m.typescriptLines)} lines of TypeScript`,
          count(m.runtimeLibraries, "runtime library", "runtime libraries"),
        ),
        m.appKb === undefined
          ? undefined
          : `app ${integer.format(m.appKb)} kB to download` +
            (m.samplesMb === undefined
              ? ""
              : `, plus ${m.samplesMb} MB of piano samples`),
      ],
    },
    { label: "Security", lines: [security(m)] },
    {
      label: "Decisions",
      lines: [
        m.decisions === undefined
          ? undefined
          : `${integer.format(m.decisions)} written down, with reasons`,
      ],
    },
  ];
  return rows
    .map(({ label, lines }) => ({
      label,
      lines: lines.filter((l): l is string => !!l),
    }))
    .filter((row) => row.lines.length > 0);
}

/** "As of the build on 9 Nov 2026", or null without a date. */
export function metricsAsOf(m: Metrics): string | null {
  return m.generated ? `As of the build on ${buildDate(m.generated)}` : null;
}
