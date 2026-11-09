/**
 * Which build of the app is running, from two small files the server
 * serves (see the Dockerfile):
 *
 * - /version.json, written when the image is built: the commit and the
 *   build time.
 * - /release.json, written when the container starts: the image tag that
 *   deploy.sh started it from (vX.Y.Z or sha-<commit>) and the environment.
 *
 * Neither exists on the dev server, where the label says so.
 */
export interface BuildInfo {
  commit?: string;
  /** When the image was built, as an ISO 8601 date-time in UTC. */
  built?: string;
  /** The image tag, e.g. "v0.5.0" or "sha-e61a10e". */
  release?: string;
  environment?: "staging" | "production";
}

const COMMIT = /^[0-9a-f]{7,40}$/;
const RELEASE = /^(v\d+\.\d+\.\d+|sha-[0-9a-f]{7,40})$/;
/** A released version's tag, e.g. "v0.8.0". */
export const VERSION_PATTERN = /^v\d+\.\d+\.\d+$/;
const ENVIRONMENTS = ["staging", "production"] as const;

function field(data: unknown, key: string): string | undefined {
  if (typeof data !== "object" || data === null) return undefined;
  const value = (data as Record<string, unknown>)[key];
  return typeof value === "string" ? value : undefined;
}

/**
 * Picks the fields out of the two files' contents, keeping only values of
 * the expected shape; anything else is left out.
 */
export function parseBuildInfo(version: unknown, release: unknown): BuildInfo {
  const info: BuildInfo = {};
  const commit = field(version, "commit");
  if (commit && COMMIT.test(commit)) info.commit = commit;
  const built = field(version, "built");
  if (built && !Number.isNaN(Date.parse(built))) info.built = built;
  const tag = field(release, "release");
  if (tag && RELEASE.test(tag)) info.release = tag;
  const environment = ENVIRONMENTS.find(
    (name) => name === field(release, "environment"),
  );
  if (environment) info.environment = environment;
  return info;
}

/** "8 Nov 2026": the day it was built, in UTC like the build itself. */
export function buildDate(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(iso));
}

/**
 * The line shown under the app's name:
 *
 * - production: "v0.5.0 · built 8 Nov 2026";
 * - staging: "Staging · built 8 Nov 2026 · e61a10e" (no version yet, so
 *   the commit says which build it is);
 * - the dev server: "Development build".
 */
export function buildLabel(info: BuildInfo): string {
  const parts: string[] = [];
  const version =
    info.release && VERSION_PATTERN.test(info.release)
      ? info.release
      : undefined;
  if (version) parts.push(version);
  if (info.environment === "staging") parts.push("Staging");
  if (info.built) parts.push(`built ${buildDate(info.built)}`);
  if (!version && info.commit) parts.push(info.commit.slice(0, 7));
  return parts.length ? parts.join(" · ") : "Development build";
}

/** The JSON at `url`, or undefined if it's missing or not JSON. */
export async function fetchJson(url: string): Promise<unknown> {
  try {
    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) return undefined;
    return (await response.json()) as unknown;
  } catch {
    // The dev server answers unknown paths with index.html, which isn't JSON.
    return undefined;
  }
}

/** Reads both files and returns the label to show. Never rejects. */
export async function loadBuildLabel(): Promise<string> {
  const [version, release] = await Promise.all([
    fetchJson("/version.json"),
    fetchJson("/release.json"),
  ]);
  return buildLabel(parseBuildInfo(version, release));
}

/**
 * The released version this server runs, e.g. "v0.8.0", or undefined on
 * staging, the dev server or before /release.json answers.
 */
export async function loadRunningVersion(): Promise<string | undefined> {
  const { release } = parseBuildInfo(
    undefined,
    await fetchJson("/release.json"),
  );
  return release && VERSION_PATTERN.test(release) ? release : undefined;
}

/**
 * Where this server runs, from /release.json: "staging", "production", or
 * undefined on the dev server and in tests.
 */
export async function loadEnvironment(): Promise<BuildInfo["environment"]> {
  return parseBuildInfo(undefined, await fetchJson("/release.json"))
    .environment;
}
