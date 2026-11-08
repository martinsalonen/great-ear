import { useEffect, useRef, useState } from "react";
import "./App.css";
import { prefetchAudio } from "./audioModule";
import { loadBuildLabel } from "./buildInfo";
import { Home } from "./Home";
import { IntervalQuiz } from "./IntervalQuiz";
import { ROUTE_HASHES, ROUTE_TITLES, parseRoute, type Route } from "./route";

/** The current page, following the URL fragment as it changes. */
function useRoute(): Route {
  const [route, setRoute] = useState(() => parseRoute(window.location.hash));
  useEffect(() => {
    const update = () => setRoute(parseRoute(window.location.hash));
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  return route;
}

export function App() {
  const route = useRoute();
  const main = useRef<HTMLElement>(null);
  const firstRender = useRef(true);

  useEffect(prefetchAudio, []);

  // Which build is running, shown next to the app's name.
  const [build, setBuild] = useState<string | null>(null);
  useEffect(() => {
    let current = true;
    void loadBuildLabel().then((label) => {
      if (current) setBuild(label);
    });
    return () => {
      current = false;
    };
  }, []);

  useEffect(() => {
    document.title = ROUTE_TITLES[route];
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    // A new page starts at the top. Moving focus there also tells screen
    // readers that the page changed, and the next Tab starts from it.
    window.scrollTo(0, 0);
    main.current?.focus();
  }, [route]);

  return (
    <>
      <main ref={main} tabIndex={-1} className={`page-${route}`}>
        <header className="app-title">
          <h1>Ear Trainer</h1>
          {/* Shown once the build is known, so the line doesn't jump. */}
          {build && <p className="build">{build} · by Martin &amp; Claude</p>}
        </header>
        {route === "home" ? (
          <Home />
        ) : (
          <>
            <nav>
              <a href={ROUTE_HASHES.home}>← All exercises</a>
            </nav>
            <IntervalQuiz />
          </>
        )}
      </main>
      <footer>
        Piano samples: Salamander Grand Piano by Alexander Holm,{" "}
        <a href="https://creativecommons.org/licenses/by/3.0/">CC BY 3.0</a>.
      </footer>
    </>
  );
}
