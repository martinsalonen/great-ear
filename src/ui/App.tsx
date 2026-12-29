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
import { MemoryQuiz } from "./MemoryQuiz";
import { MelodyQuiz } from "./MelodyQuiz";
import { OfflineNote } from "./OfflineNote";
import { ProgressionQuiz } from "./ProgressionQuiz";
import { ROUTE_PATHS, ROUTE_TITLES } from "./route";
import { UpdateButton } from "./UpdateButton";
import { useRoute } from "./useRoute";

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

  const siteLinks = (
    <nav aria-label="Site" className="site-nav">
      {/* Each page's link, except on that page itself. */}
      {route !== "changes" && <a href={ROUTE_PATHS.changes}>What's new</a>}
      {route !== "about" && <a href={ROUTE_PATHS.about}>About</a>}
      <a
        className="github-link"
        href={REPO_URL}
        aria-label="Source code on GitHub"
      >
        <GitHubMark />
      </a>
    </nav>
  );
  const refined =
    route === "intervals" ||
    route === "degrees" ||
    route === "chords" ||
    route === "progressions" ||
    route === "melodies" ||
    route === "memory";
  const title = (
    <h1>
      {(route === "home" || refined) && (
        <svg
          width="30"
          height="36"
          viewBox="0 0 30 36"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path
            d="M4.5 16v-3a10.5 10.5 0 0 1 21 0c0 6.6-5.2 8.2-6.8 13-1.2 3.8-3.2 7-7 7-2.6 0-4.4-1.5-5.2-3.6"
            stroke="var(--primary)"
            strokeWidth="3"
          />
          <path
            d="M9.5 14.5V13a5.5 5.5 0 0 1 11 0c0 3-1.8 4.3-3.5 6"
            stroke="var(--primary)"
            strokeWidth="2.2"
          />
          <path d="M14.2 23V14.5l3 1.8" stroke="currentColor" strokeWidth="2" />
          <ellipse
            cx="11.4"
            cy="23.4"
            rx="3.6"
            ry="2.8"
            fill="currentColor"
            transform="rotate(-20 11.4 23.4)"
          />
        </svg>
      )}
      Great Ear
    </h1>
  );
  const back = (
    <nav aria-label="Back">
      <a href={ROUTE_PATHS.home}>← All exercises</a>
    </nav>
  );
  return (
    <>
      <main
        ref={main}
        tabIndex={-1}
        className={`page-${route}${refined ? " refined" : ""}`}
      >
        {/* Complete at first paint: nothing here waits for the build files,
            so the page below never moves when they arrive (#8). The staging
            tag comes later, into a slot that always keeps its room. */}
        <header className="app-title">
          {refined ? (
            <a
              className="brand-back"
              aria-label="← All exercises"
              href={ROUTE_PATHS.home}
            >
              {title}
            </a>
          ) : (
            title
          )}
          <span className="tag-slot">
            {branding === STAGING_BRANDING && (
              <span className="staging-tag">Staging</span>
            )}
          </span>
          <div className="app-links">
            {__OFFLINE__ && route === "home" && (
              <UpdateButton onUpdating={setUpdating} />
            )}
            {!refined && siteLinks}
          </div>
        </header>
        {route === "home" ? (
          <>
            <Home />
            <ComingSoon />
          </>
        ) : (
          <>
            {!refined && back}
            {route === "intervals" ? (
              <IntervalQuiz />
            ) : route === "degrees" ? (
              <DegreeQuiz />
            ) : route === "chords" ? (
              <ChordQuiz />
            ) : route === "progressions" ? (
              <ProgressionQuiz />
            ) : route === "melodies" ? (
              <MelodyQuiz />
            ) : route === "memory" ? (
              <MemoryQuiz />
            ) : route === "changes" ? (
              <Changes />
            ) : (
              <About />
            )}
          </>
        )}
      </main>
      <footer>
        {refined && siteLinks}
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
