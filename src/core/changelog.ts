/**
 * What the public "What's new" page may list (src/ui/Changes.tsx). CD's
 * metrics job (scripts/metrics.mjs) passes it the titles of the PRs merged
 * into main, release by release, and only what this lets through is built
 * into the site. Plain TypeScript with no imports, so Node runs it as is.
 *
 * - Releases up to v0.8.0 (the history before the public-title rule):
 *   only new features, and the user-facing fixes named below, reviewed by
 *   name on 2026-11-09. Their docs and CI titles together would sketch the
 *   security setup. That history never changes, so a fixed list is reliable.
 * - Everything merged after v0.8.0, released or not, follows the rule in
 *   CLAUDE.md that PR titles are public, so all of it is listed.
 * - Any title naming internal infrastructure or secrets is dropped as well,
 *   as a backstop for slips.
 */

export type ChangeKind = "feat" | "fix" | "docs" | "deps" | "chore";

export interface Change {
  kind: ChangeKind;
  text: string;
}

/** The last release whose titles weren't written to be public. */
export const LAST_EARLY_RELEASE = "v0.8.0";

/** User-facing fixes from those releases, reviewed by name. */
export const EARLY_FIXES_SHOWN: ReadonlySet<string> = new Set([
  "Stop the note when leaving the quiz page",
]);

/**
 * Words that mark a title as internal: never public, in any release. Any
 * host under marsal.io other than the site's old address, ear.marsal.io,
 * which redirects to greatear.app (hosts
 * under that one included, such as test.ear.marsal.io), and any .local
 * name, count as internal (a title naming two such hosts got through
 * an earlier, narrower list; docs/security-incidents.md, 2026-11-09).
 * The rest are generic words, not the names of the products in use, as
 * this file is published.
 */
export const INTERNAL =
  /-stg|\b(?!ear\.marsal\.io\b)[a-z0-9-]+\.marsal\.io|[a-z0-9-]\.ear\.marsal\.io|\.local\b|\b10\.\d+\.\d+|\bnas\b|\bproxy\b|\bdns\b|\bdeploy(\.sh| script)|vlan|\bssh\b|runner|credential|secret|token|password|firewall/i;

/**
 * Whether a list can be built safely from these release tags. Without the
 * last early release's tag (a checkout without tags, for example), early
 * history couldn't be told apart and would be published unlimited, so there
 * is no list at all: it fails closed.
 */
export function canListChanges(tags: readonly string[]): boolean {
  return tags.includes(LAST_EARLY_RELEASE);
}

/** "v0.8.0" → [0, 8, 0]. */
function versionParts(tag: string): number[] {
  return tag.slice(1).split(".").map(Number);
}

/** Whether a release tag is from the history before public titles. */
export function isEarlyRelease(tag: string): boolean {
  const [a, b] = [versionParts(tag), versionParts(LAST_EARLY_RELEASE)];
  for (let i = 0; i < 3; i++) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) < (b[i] ?? 0);
  }
  return true;
}

/**
 * A Conventional Commit title as a change: "feat(ui): harmonic intervals
 * (#84)" → { kind: "feat", text: "Harmonic intervals" }. Dependency updates
 * (scope `deps`) are "deps"; types other than feat, fix and docs are
 * "chore". The PR number goes: readers can't open the private repository.
 */
export function changeEntry(subject: string): Change {
  const match = /^(\w+)(\(([^)]*)\))?!?:\s*(.+)$/.exec(subject);
  const type = match?.[1]?.toLowerCase() ?? "other";
  const scope = match?.[3]?.toLowerCase() ?? "";
  const text = (match?.[4] ?? subject).replace(/\s*\(#\d+\)$/, "").trim();
  const kind: ChangeKind =
    scope === "deps"
      ? "deps"
      : type === "feat" || type === "fix" || type === "docs"
        ? type
        : "chore";
  return { kind, text: text.charAt(0).toUpperCase() + text.slice(1) };
}

/**
 * The changes the public page may list from these titles. `early` is true
 * for releases up to LAST_EARLY_RELEASE.
 */
export function publicChanges(subjects: string[], early: boolean): Change[] {
  return subjects
    .filter((subject) => subject.trim() && !INTERNAL.test(subject))
    .map(changeEntry)
    .filter(
      (change) =>
        !early ||
        change.kind === "feat" ||
        (change.kind === "fix" && EARLY_FIXES_SHOWN.has(change.text)),
    );
}
