/**
 * Whether the app can be used offline (#42): the one switch for all of it.
 *
 * - true: the app registers the service worker (worker.js), which saves every
 *   file of the site on the device and answers from there.
 * - false: the app registers nothing and deletes what was saved, and /sw.js
 *   is the removal worker (removal-worker.js), which has browsers forget the
 *   service worker.
 *
 * If offline use ever goes wrong, rolling back to a version with this off, or
 * releasing one, repairs people's devices: browsers keep a service worker
 * until another /sw.js replaces it, and a missing file doesn't count. v0.23.0
 * was the first version with the removal worker, so never roll back further.
 *
 * Before switching it on, try two things on the test copy: rolling back to a
 * version with it off and forward again, and the installed app on an iPhone
 * in flight mode, as no test covers Safari.
 */
export const OFFLINE = false;

/**
 * The switch, unless the browser tests set OFFLINE to "on" or "off" in the
 * environment to try both positions (e2e/offline/).
 */
export function offlineOn(override = process.env.OFFLINE): boolean {
  if (override === "on") return true;
  if (override === "off") return false;
  return OFFLINE;
}
