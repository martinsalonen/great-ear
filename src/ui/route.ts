/**
 * The app's pages. The part of the URL after "#" (the fragment) picks the
 * page. Browsers don't send the fragment to the server, so every page is
 * the same index.html there, and the back button still works because each
 * change of fragment is a new history entry.
 */
export type Route =
  | "home"
  | "intervals"
  | "degrees"
  | "chords"
  | "progressions"
  | "about"
  | "changes";

/** The link to each page. */
export const ROUTE_HASHES: Record<Route, string> = {
  home: "#/",
  intervals: "#/intervals",
  degrees: "#/degrees",
  chords: "#/chords",
  progressions: "#/progressions",
  about: "#/about",
  changes: "#/changes",
};

/** The browser tab's title on each page. */
export const ROUTE_TITLES: Record<Route, string> = {
  home: "Great Ear",
  intervals: "Intervals · Great Ear",
  degrees: "Scale degrees · Great Ear",
  chords: "Chords · Great Ear",
  progressions: "Chord progressions · Great Ear",
  about: "How is this built? · Great Ear",
  changes: "What's new · Great Ear",
};

/**
 * Turns `location.hash` into a page. A trailing slash doesn't matter, and
 * anything unknown, or no fragment at all, shows the home page.
 */
export function parseRoute(hash: string): Route {
  const path = hash.replace(/\/+$/, "");
  const found = (Object.keys(ROUTE_HASHES) as Route[]).find(
    (route) => route !== "home" && ROUTE_HASHES[route] === path,
  );
  return found ?? "home";
}
