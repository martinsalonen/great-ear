/**
 * What the public "What's new" page may list (src/ui/Changes.tsx). CD's
 * metrics job (scripts/metrics.mjs) passes it the titles of the PRs merged
 * into main, release by release, and only what this lets through is built
 * into the site. Plain TypeScript with no imports, so Node runs it as is.
 *
 * - Every title is listed: PR titles are written to be public
 *   (CONTRIBUTING.md).
 * - Any title naming internal infrastructure or secrets is dropped as well,
 *   as a backstop for slips.
 */

export type ChangeKind = "feat" | "fix" | "docs" | "deps" | "chore";

export interface Change {
  kind: ChangeKind;
  text: string;
}

/**
 * Words that mark a title as internal: never public, in any release. Any
 * host under marsal.io other than the site's old address, ear.marsal.io,
 * which redirects to greatear.app (hosts
 * under that one included, such as test.ear.marsal.io), and any .local
 * name, count as internal (a title naming two such hosts got through
 * an earlier, narrower list).
 * The rest are generic words, not the names of the products in use, as
 * this file is published.
 */
export const INTERNAL =
  /-stg|\b(?!ear\.marsal\.io\b)[a-z0-9-]+\.marsal\.io|[a-z0-9-]\.ear\.marsal\.io|\.local\b|\b10\.\d+\.\d+|\bnas\b|\bproxy\b|\bdns\b|\bdeploy(\.sh| script)|vlan|\bssh\b|runner|credential|secret|token|password|firewall/i;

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

/** The changes the public page may list from these titles. */
export function publicChanges(subjects: string[]): Change[] {
  return subjects
    .filter((subject) => subject.trim() && !INTERNAL.test(subject))
    .map(changeEntry);
}
