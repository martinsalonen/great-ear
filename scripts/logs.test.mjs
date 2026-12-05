import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { countDecisions, countIncidents, readLog } from "./logs.mjs";

const dir = mkdtempSync(join(tmpdir(), "logs-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("readLog", () => {
  it("reads a log that's there", () => {
    const path = join(dir, "log.md");
    writeFileSync(path, "# Log\n");
    expect(readLog(path)).toBe("# Log\n");
  });

  it("gives null for one that isn't", () => {
    expect(readLog(join(dir, "missing.md"))).toBeNull();
    expect(readLog(join(dir, "no-such-folder", "log.md"))).toBeNull();
  });
});

describe("countDecisions", () => {
  it("counts the sections, not the title or smaller headings", () => {
    expect(
      countDecisions("# Decisions\n\n## One\n\n### Detail\n\n## Two\n"),
    ).toBe(2);
  });

  it("has no count without a log", () => {
    expect(countDecisions(null)).toBeNull();
  });
});

describe("countIncidents", () => {
  const entry = (title, status) =>
    `## 2026-11-07: ${title}\n\n- **Status:** ${status}\n- **Severity:** low\n\n`;

  it("tells near misses and open incidents apart", () => {
    const log =
      "# Security incidents\n\n" +
      entry("One", "fixed.") +
      entry("Two", "near miss. Never applied.") +
      entry("Three", "open") +
      "## 2026-11-08: Four\n\nNo status line.\n";
    expect(countIncidents(log)).toEqual({ total: 4, nearMisses: 1, open: 2 });
  });

  it("doesn't count the entry template or other sections", () => {
    const log =
      "# Security incidents\n\n## Entry template\n\n" +
      "## YYYY-MM-DD: short title\n\n- **Status:** open / fixed\n\n" +
      entry("One", "fixed");
    expect(countIncidents(log)).toEqual({ total: 1, nearMisses: 0, open: 0 });
  });

  it("has no counts without a log", () => {
    expect(countIncidents(null)).toBeNull();
  });
});
