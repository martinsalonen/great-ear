import { useEffect, useRef, useState } from "react";
import "./App.css";
import { prefetchAudio } from "./audioModule";
import {
  PRODUCTION_BRANDING,
  STAGING_BRANDING,
  applyBranding,
  brandingFor,
} from "./branding";
import { loadBuildLabel, loadEnvironment } from "./buildInfo";
import { About } from "./About";
import { Changes } from "./Changes";
import { ChordQuiz } from "./ChordQuiz";
import { ComingSoon } from "./ComingSoon";
import { DegreeQuiz } from "./DegreeQuiz";
import { GitHubMark } from "./GitHubMark";
import { Home } from "./Home";
import { IntervalQuiz } from "./IntervalQuiz";
import { FEEDBACK_EMAIL, LICENSE_URL, NEW_ISSUE_URL, REPO_URL } from "./links";
import { OfflineNote } from "./OfflineNote";
import { ProgressionQuiz } from "./ProgressionQuiz";
import { ROUTE_HASHES, ROUTE_TITLES, parseRoute, type Route } from "./route";
import { UpdateButton } from "./UpdateButton";

/**
 * The current page, following the URL fragment as it changes. While `held`, it
 * stays the same, and catches up afterwards.
 */
function useRoute(held: boolean): Route {
  const [route, setRoute] = useState(() => parseRoute(window.location.hash));
  useEffect(() => {
    if (held) return;
    const update = () => setRoute(parseRoute(window.location.hash));
    update();
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, [held]);
  return route;
}

export function App() {
  // An update loads the page again. Until then, the browser's Back and Forward
  // buttons mustn't open an exercise: the update would interrupt it.
  const [updating, setUpdating] = useState(false);
  const route = useRoute(updating);
  const main = useRef<HTMLElement>(null);
  const firstRender = useRef(true);

  useEffect(prefetchAudio, []);

  // Which build is running, shown in the footer.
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
        {/* Complete at first paint: nothing here waits for the build files,
            so the page below never moves when they arrive (#8). The staging
            tag comes later, into a slot that always keeps its room. */}
        <header className="app-title">
          <h1>
            {route === "home" && (
              <img
                src={branding.appleTouchIcon}
                width="40"
                height="40"
                alt=""
              />
            )}
            Great Ear
          </h1>
          <span className="tag-slot">
            {branding === STAGING_BRANDING && (
              <span className="staging-tag">Staging</span>
            )}
          </span>
          <div className="app-links">
            {__OFFLINE__ && route === "home" && (
              <UpdateButton onUpdating={setUpdating} />
            )}
            <nav aria-label="Site" className="site-nav">
              {/* Each page's link, except on that page itself. */}
              {route !== "changes" && (
                <a href={ROUTE_HASHES.changes}>What's new</a>
              )}
              {route !== "about" && <a href={ROUTE_HASHES.about}>About</a>}
              <a
                className="github-link"
                href={REPO_URL}
                aria-label="Source code on GitHub"
              >
                <GitHubMark />
              </a>
            </nav>
          </div>
        </header>
        {route === "home" ? (
          <>
            <Home />
            <ComingSoon />
          </>
        ) : (
          <>
            <nav aria-label="Back">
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
        {/* role="list": Safari drops a list's meaning once its bullets are
            styled away. */}
        <ul className="footer-links" role="list">
          {build && <li className="build">{build}</li>}
          {__OFFLINE__ && route === "home" && <OfflineNote />}
          <li>
            <a href={LICENSE_URL}>Code licence (AGPLv3)</a>
          </li>
          <li>
            <a href={REPO_URL}>Source on GitHub</a>
          </li>
          <li>
            <a href={`mailto:${FEEDBACK_EMAIL}`}>Email feedback</a>
          </li>
          <li>
            <a href={NEW_ISSUE_URL}>Report a problem on GitHub</a>
          </li>
        </ul>
        <p>
          Piano samples from Salamander Grand Piano by Alexander Holm,{" "}
          <a href="https://creativecommons.org/licenses/by/3.0/">CC BY 3.0</a>.
        </p>
      </footer>
    </>
  );
}
