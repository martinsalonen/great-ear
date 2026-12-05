// Counts the entries in the project's logs, for the "In numbers" card
// (scripts/metrics.mjs). A log that isn't there gives null, so the card
// leaves its figures out instead of saying 0.

import { existsSync, readFileSync } from "node:fs";

/** The text of a log, or null if there's no such file. */
export function readLog(path) {
  return existsSync(path) ? readFileSync(path, "utf8") : null;
}

/** How many decisions the log holds: one "## …" section each. */
export function countDecisions(log) {
  if (log === null) return null;
  return (log.match(/^## /gm) ?? []).length;
}

/**
 * The security log's totals: one "## YYYY-MM-DD: …" section per incident,
 * each with a "**Status:**" line that starts with "fixed", "near miss" or
 * something else, which counts as still open.
 */
export function countIncidents(log) {
  if (log === null) return null;
  const statuses = log
    .split(/^## \d{4}-\d{2}-\d{2}:/m)
    .slice(1)
    .map((entry) => /\*\*Status:\*\*\s*(.*)/.exec(entry)?.[1]?.trim() ?? "");
  return {
    total: statuses.length,
    nearMisses: statuses.filter((s) => /^near miss/i.test(s)).length,
    open: statuses.filter((s) => !/^(fixed|near miss)/i.test(s)).length,
  };
}
