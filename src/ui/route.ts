/** The app, hosting rules and offline worker all use these same addresses. */
export const ROUTE_PATHS = {
  home: "/",
  intervals: "/intervals",
  degrees: "/degrees",
  chords: "/chords",
  progressions: "/progressions",
  melodies: "/melodies",
  memory: "/musical-memory",
  about: "/about",
  changes: "/changes",
};

export type Route = keyof typeof ROUTE_PATHS;
export const PAGE_PATHS = Object.values(ROUTE_PATHS);

/** Both spellings open the same page. Other paths still get a 404. */
export const PAGE_ADDRESSES = PAGE_PATHS.flatMap((path) =>
  path === "/" ? [path] : [path, path + "/"],
);

/** The browser tab's title on each page. */
export const ROUTE_TITLES: Record<Route, string> = {
  home: "Great Ear",
  intervals: "Intervals · Great Ear",
  degrees: "Scale degrees · Great Ear",
  chords: "Chords · Great Ear",
  progressions: "Chord progressions · Great Ear",
  melodies: "Melodies · Great Ear",
  memory: "Musical memory · Great Ear",
  about: "About · Great Ear",
  changes: "What's new · Great Ear",
};

/** Old bookmarks used #/page, with an optional trailing slash. */
export function parseRoute(address: string): Route {
  const path = address.replace(/^#/, "").replace(/\/+$/, "");
  const found = (Object.keys(ROUTE_PATHS) as Route[]).find(
    (route) => ROUTE_PATHS[route] === path,
  );
  return found ?? "home";
}
