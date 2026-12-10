import type { Change, ChangeKind } from "../core/changelog";
import { VERSION_PATTERN, buildDate } from "./buildInfo";

export type { Change, ChangeKind };

/*
 * The "What's new" list, from /metrics.json's `changes`, which CD's metrics
 * job works out from the titles of merged PRs (scripts/metrics.mjs), limited
 * to what may be public (src/core/changelog.ts).
 */

export interface Release {
  version: string;
  /** The day it was tagged, YYYY-MM-DD. */
  date: string;
  entries: Change[];
}

export interface Changes {
  /** Merged since the last release: what the next one will contain. */
  unreleased: Change[];
  /** Newest first. */
  releases: Release[];
}

const KINDS: readonly ChangeKind[] = ["feat", "fix", "docs", "deps", "chore"];

/** The labels shown next to each change. */
export const KIND_LABELS: Record<ChangeKind, string> = {
  feat: "New",
  fix: "Fixed",
  docs: "Docs",
  deps: "Updates",
  chore: "Behind the scenes",
};

/** What a tester notices; the rest shows only with "Show all changes". */
export const VISIBLE_KINDS: readonly ChangeKind[] = ["feat", "fix"];

function field(data: unknown, key: string): unknown {
  return typeof data === "object" && data !== null
    ? (data as Record<string, unknown>)[key]
    : undefined;
}

function entries(data: unknown): Change[] {
  if (!Array.isArray(data)) return [];
  return data.flatMap((item) => {
    const kind = KINDS.find((k) => k === field(item, "kind"));
    const text = field(item, "text");
    return kind && typeof text === "string" && text.trim()
      ? [{ kind, text: text.trim() }]
      : [];
  });
}

/**
 * The list from `metrics.changes`, keeping only well-formed parts, or null
 * if there's none.
 */
export function parseChanges(data: unknown): Changes | null {
  const releases = field(data, "releases");
  if (!Array.isArray(releases)) return null;
  return {
    unreleased: entries(field(data, "unreleased")),
    releases: releases.flatMap((release) => {
      const version = field(release, "version");
      const date = field(release, "date");
      return typeof version === "string" &&
        VERSION_PATTERN.test(version) &&
        typeof date === "string" &&
        /^\d{4}-\d{2}-\d{2}$/.test(date)
        ? [{ version, date, entries: entries(field(release, "entries")) }]
        : [];
    }),
  };
}

/** One group on the page: a release, or what's not released yet. */
export interface Group {
  title: string;
  /** "9 Nov 2026", for a release. */
  date?: string;
  entries: Change[];
}

const DATE = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/**
 * The groups to show, newest first. The image is built before it's
 * released, so its newest changes have no tag yet: they're named after the
 * running release (from /release.json) when there is one, and "Not
 * released yet" otherwise, as on staging. A running release is dated by
 * `runningBuilt`, when the image was built (/version.json), the date the
 * footer shows. Only new features and fixes show unless `all` is set.
 */
export function changeGroups(
  changes: Changes,
  runningRelease: string | undefined,
  all: boolean,
  runningBuilt?: string,
): Group[] {
  const shown = (list: Change[]) =>
    all ? list : list.filter((change) => VISIBLE_KINDS.includes(change.kind));
  const groups: Group[] = [];
  if (changes.unreleased.length > 0) {
    const released =
      runningRelease &&
      !changes.releases.some((r) => r.version === runningRelease)
        ? runningRelease
        : undefined;
    groups.push({
      title: released ?? "Not released yet",
      // Only once it's released: a date on "Not released yet" would read
      // as a release date.
      ...(released && runningBuilt ? { date: buildDate(runningBuilt) } : {}),
      entries: shown(changes.unreleased),
    });
  }
  for (const release of changes.releases) {
    groups.push({
      title: release.version,
      date: DATE.format(new Date(`${release.date}T00:00:00Z`)),
      entries: shown(release.entries),
    });
  }
  return groups;
}
