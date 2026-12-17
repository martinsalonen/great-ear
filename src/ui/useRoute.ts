import { useEffect, useState } from "react";
import { PAGE_PATHS, ROUTE_PATHS, parseRoute, type Route } from "./route";

function oldBookmark() {
  // An older offline copy can still write #/chords on a path like /intervals.
  return location.hash.startsWith("#/");
}

function currentRoute() {
  return parseRoute(oldBookmark() ? location.hash : location.pathname);
}

/** Keep the browser's usual behaviour for new tabs, downloads and other sites. */
function pageLink(event: MouseEvent) {
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey ||
    !(event.target instanceof Element)
  )
    return null;
  const path = event.target
    .closest("a[href]:not([target]):not([download])")
    ?.getAttribute("href");
  return path && PAGE_PATHS.includes(path) ? path : null;
}

/** Hold the start page during an update, then follow the latest address. */
export function useRoute(held: boolean): Route {
  const [route, setRoute] = useState(currentRoute);
  useEffect(() => {
    function follow() {
      const next = currentRoute();
      const path = ROUTE_PATHS[next];
      if (oldBookmark() || location.pathname !== path) {
        // Replace the entry in place so Back doesn't visit it twice.
        const hash = oldBookmark() ? "" : location.hash;
        history.replaceState(history.state, "", path + location.search + hash);
      }
      if (!held) setRoute(next);
    }
    function click(event: MouseEvent) {
      const path = pageLink(event);
      if (!path) return;
      event.preventDefault();
      if (held) return;
      history.pushState(null, "", path);
      follow();
    }
    follow();
    document.addEventListener("click", click);
    window.addEventListener("popstate", follow);
    window.addEventListener("hashchange", follow);
    return () => {
      document.removeEventListener("click", click);
      window.removeEventListener("popstate", follow);
      window.removeEventListener("hashchange", follow);
    };
  }, [held]);
  return route;
}
