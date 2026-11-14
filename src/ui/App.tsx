import { useEffect, useRef, useState } from "react";
import "./App.css";
import { prefetchAudio } from "./audioModule";
import { PRODUCTION_BRANDING, applyBranding, brandingFor } from "./branding";
import { loadBuildLabel, loadEnvironment } from "./buildInfo";
import { About } from "./About";
import { Changes } from "./Changes";
import { ChordQuiz } from "./ChordQuiz";
import { DegreeQuiz } from "./DegreeQuiz";
import { Home } from "./Home";
import { IntervalQuiz } from "./IntervalQuiz";
import { ProgressionQuiz } from "./ProgressionQuiz";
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

  // Staging gets its own name and icon, so an installed copy is told apart
  // from production's (src/ui/branding.ts).
  const [branding, setBranding] = useState(PRODUCTION_BRANDING);
  useEffect(() => {
    let current = true;
    void loadEnvironment().then((environment) => {
      if (!current) return;
      const chosen = brandingFor(environment);
      applyBranding(chosen);
      setBranding(chosen);
    });
    return () => {
      current = false;
    };
  }, []);

  useEffect(() => {
    document.title = branding.titlePrefix + ROUTE_TITLES[route];
  }, [route, branding]);

  useEffect(() => {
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
          <h1>Great Ear</h1>
          {/* The whole line appears at once, when the build is known, so
              the link doesn't move as someone goes to tap it. */}
          {build && (
            <p className="build">
              <span>{build} · by Martin &amp; Claude</span>
              {/* Each page's link, except on that page itself. */}
              {route !== "changes" && (
                <>
                  <span aria-hidden="true"> · </span>
                  <a href={ROUTE_HASHES.changes}>What's new</a>
                </>
              )}
              {route !== "about" && (
                <>
                  <span aria-hidden="true"> · </span>
                  <a href={ROUTE_HASHES.about}>How is this built?</a>
                </>
              )}
            </p>
          )}
        </header>
        {route === "home" ? (
          <Home />
        ) : (
          <>
            <nav>
              <a href={ROUTE_HASHES.home}>← All exercises</a>
            </nav>
            {route === "intervals" ? (
              <IntervalQuiz />
            ) : route === "degrees" ? (
              <DegreeQuiz />
            ) : route === "chords" ? (
              <ChordQuiz />
            ) : route === "progressions" ? (
              <ProgressionQuiz />
            ) : route === "changes" ? (
              <Changes />
            ) : (
              <About />
            )}
          </>
        )}
      </main>
      <footer>
        <p>
          Piano samples: Salamander Grand Piano by Alexander Holm,{" "}
          <a href="https://creativecommons.org/licenses/by/3.0/">CC BY 3.0</a>.
        </p>
      </footer>
    </>
  );
}
