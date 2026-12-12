import { useEffect, useState, type ReactNode } from "react";
import { fetchJson } from "./buildInfo";
import {
  FEEDBACK_EMAIL,
  MAINTAINER_URL,
  NEW_ISSUE_URL,
  REPO_URL,
  SECURITY_URL,
} from "./links";
import {
  metricsAsOf,
  metricsRows,
  parseMetrics,
  type Metrics,
} from "./metrics";

/** One topic that opens and closes when its title is clicked. */
function Topic({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="topic">
      <summary>
        <h4>{title}</h4>
      </summary>
      <div className="topic-body">{children}</div>
    </details>
  );
}

type Actor = "agent" | "maintainer" | "auto";

/** One way into the loop, shown as a small card inside the first step. */
interface Way {
  title: string;
  plain: string;
  dev: string;
}

interface FlowStep {
  title: string;
  /** What happens, in everyday words. */
  plain?: string;
  /** The same step in developer terms. */
  dev?: string;
  /** Alternative ways to do the step, side by side, instead of plain and dev. */
  ways?: [Way, Way];
  /** Who's involved, shown as a tag. */
  who: string;
  /** Who mainly does it, which sets the card's colour. */
  actor: Actor;
}

/** The delivery loop, from the top. */
const FLOW: FlowStep[] = [
  {
    title: "Start & plan",
    ways: [
      { title: "An issue", plain: "on GitHub", dev: "agent plans it" },
      {
        title: "A live session",
        plain: "in a terminal",
        dev: "with the agent",
      },
    ],
    who: "Agent + human",
    actor: "agent",
  },
  {
    title: "Build & try",
    plain: "Built, tried on a phone",
    dev: "own branch · Vite dev server",
    who: "Agent + human",
    actor: "agent",
  },
  {
    title: "Verify",
    plain: "Automated checks run",
    dev: "Actions: 7 checks · AI review",
    who: "Automated",
    actor: "auto",
  },
  {
    title: "Decide",
    plain: "The maintainer reviews, merges",
    dev: "merge · newest build → staging",
    who: "Maintainer",
    actor: "maintainer",
  },
  {
    title: "Release",
    plain: "A tested build goes live",
    dev: "version vX.Y.Z · then deploy",
    who: "Maintainer",
    actor: "maintainer",
  },
];

/** Where each key entry starts, spaced for its label. */
const LEGEND_X = [24, 136, 250];

const LEGEND: { actor: Actor; label: string }[] = [
  { actor: "agent", label: "AI agent" },
  { actor: "maintainer", label: "Maintainer" },
  { actor: "auto", label: "Automated" },
];

const DIAGRAM_LABEL =
  "A loop of five steps. " +
  "1, Start and plan, one of two ways: from a GitHub issue, which the AI agent plans in a live session, or hands-on in such a session in a terminal. The maintainer answers the agent's questions. " +
  "2, Build and try: the agent builds it on its own branch, and the maintainer tries it on a computer and a phone. " +
  "3, Verify: GitHub Actions runs seven automated checks, and AI tools assist with review; if a check fails, it goes back to building. " +
  "4, Decide: the maintainer reviews and merges, which builds the app; the newest good build goes to staging, a test copy. " +
  "5, Release: the maintainer gives a build that passed staging a version, then puts that exact build live as a separate step. " +
  "Then the next change starts again at step 1.";

/**
 * The loop every change goes around, as a picture: a card per step, in
 * everyday words with the developer terms underneath, coloured by who does
 * it. The first step shows its two ways in. Arrows lead back to the start
 * for the next change, and from a failed check back to building.
 */
function LoopDiagram() {
  // Cards in a column, with room on both sides for the arrows back.
  const [left, width, gap] = [44, 256, 24];
  const right = left + width;
  const middle = left + width / 2;
  const heights = FLOW.map((step) => (step.ways ? 122 : 88));
  const tops = heights.map(
    (_, i) => 8 + heights.slice(0, i).reduce((sum, h) => sum + h + gap, 0),
  );
  const top = (i: number) => tops[i] ?? 0;
  const height = (i: number) => heights[i] ?? 0;
  const centre = (i: number) => top(i) + height(i) / 2;
  const last = FLOW.length - 1;
  const legendY = top(last) + height(last) + 30;
  return (
    <figure className="loop">
      <svg
        className="loop-diagram"
        viewBox={`0 0 340 ${legendY + 16}`}
        role="img"
        aria-label={DIAGRAM_LABEL}
      >
        {/* Down from each step to the next. */}
        {FLOW.slice(0, last).map((step, i) => {
          const [from, to] = [top(i) + height(i) + 4, top(i + 1) - 5];
          return (
            <path
              key={step.title}
              className="loop-arrow"
              d={`M ${middle} ${from} V ${to} M ${middle - 5} ${to - 5} L ${middle} ${to} L ${middle + 5} ${to - 5}`}
            />
          );
        })}
        {/* From the release back to the start: the next change. */}
        <path
          className="loop-arrow loop-back"
          d={`M ${left - 2} ${centre(last)} H 24 V ${centre(0)} H ${left - 4} M ${left - 9} ${centre(0) - 5} L ${left - 4} ${centre(0)} L ${left - 9} ${centre(0) + 5}`}
        />
        <text
          className="loop-note"
          transform={`translate(14 ${(centre(0) + centre(last)) / 2}) rotate(-90)`}
          textAnchor="middle"
        >
          next change
        </text>
        {/* From a failed check back to building. */}
        <path
          className="loop-arrow loop-back"
          d={`M ${right + 2} ${centre(2)} H 318 V ${centre(1)} H ${right + 4} M ${right + 9} ${centre(1) - 5} L ${right + 4} ${centre(1)} L ${right + 9} ${centre(1) + 5}`}
        />
        <text
          className="loop-note"
          transform={`translate(330 ${(centre(1) + centre(2)) / 2}) rotate(90)`}
          textAnchor="middle"
        >
          check fails
        </text>

        {FLOW.map((step, i) => {
          const y = top(i);
          const tagWidth = step.who.length * 5.6 + 16;
          const wayWidth = (width - 24 - 10) / 2;
          return (
            <g key={step.title} className={`loop-step loop-${step.actor}`}>
              <rect
                className="loop-card"
                x={left}
                y={y}
                width={width}
                height={height(i)}
                rx={14}
              />
              <circle
                className="loop-number"
                cx={left + 20}
                cy={y + 24}
                r={11}
              />
              <text
                className="loop-number-text"
                x={left + 20}
                y={y + 24}
                textAnchor="middle"
                dominantBaseline="central"
              >
                {i + 1}
              </text>
              <text className="loop-title" x={left + 38} y={y + 29}>
                {step.title}
              </text>
              <rect
                className="loop-tag"
                x={right - 10 - tagWidth}
                y={y + 13}
                width={tagWidth}
                height={20}
                rx={10}
              />
              <text
                className="loop-tag-text"
                x={right - 10 - tagWidth / 2}
                y={y + 23}
                textAnchor="middle"
                dominantBaseline="central"
              >
                {step.who}
              </text>
              {step.plain && (
                <text className="loop-plain" x={left + 16} y={y + 56}>
                  {step.plain}
                </text>
              )}
              {step.dev && (
                <text className="loop-dev" x={left + 16} y={y + 76}>
                  {step.dev}
                </text>
              )}
              {step.ways?.map((way, w) => {
                const x = left + 12 + w * (wayWidth + 10);
                const wayTop = y + 42;
                return (
                  <g key={way.title} className="loop-way">
                    <rect
                      className="loop-way-card"
                      x={x}
                      y={wayTop}
                      width={wayWidth}
                      height={68}
                      rx={10}
                    />
                    <text className="loop-way-title" x={x + 10} y={wayTop + 21}>
                      {way.title}
                    </text>
                    <text className="loop-way-plain" x={x + 10} y={wayTop + 38}>
                      {way.plain}
                    </text>
                    <text className="loop-dev" x={x + 10} y={wayTop + 56}>
                      {way.dev}
                    </text>
                  </g>
                );
              })}
            </g>
          );
        })}

        {LEGEND.map(({ actor, label }, i) => (
          <g key={actor} className={`loop-${actor}`}>
            <rect
              className="loop-card"
              x={LEGEND_X[i]}
              y={legendY - 6}
              width={12}
              height={12}
              rx={3}
            />
            <text
              className="loop-note"
              x={(LEGEND_X[i] ?? 0) + 18}
              y={legendY + 4}
            >
              {label}
            </text>
          </g>
        ))}
      </svg>
    </figure>
  );
}

/**
 * The "In numbers" card's contents, from /metrics.json. It's written when
 * the live site is built, so the dev server and tests without it say so.
 */
function InNumbers() {
  // undefined while loading, null if there are no numbers.
  const [metrics, setMetrics] = useState<Metrics | null | undefined>();
  useEffect(() => {
    let current = true;
    void fetchJson("/metrics.json").then((data) => {
      if (current) setMetrics(parseMetrics(data));
    });
    return () => {
      current = false;
    };
  }, []);

  if (metrics === undefined) return <p>Loading the numbers…</p>;
  if (metrics === null) {
    return (
      <p>
        The numbers are worked out each time the live site is built, so they
        don't show here.
      </p>
    );
  }
  const asOf = metricsAsOf(metrics);
  return (
    <>
      {asOf && <p className="metrics-as-of">{asOf}</p>}
      <dl className="metrics">
        {metricsRows(metrics).map(({ label, lines }) => (
          <div key={label}>
            <dt>{label}</dt>
            {lines.map((text) => (
              <dd key={text}>{text}</dd>
            ))}
          </div>
        ))}
      </dl>
    </>
  );
}

/**
 * What the app is, privacy, where the source is, and how it's made. It's a
 * public page, so it describes the approach, not the infrastructure: no
 * hostnames except the site's own public ones, no servers or network details.
 */
export function About() {
  return (
    <section aria-labelledby="about-heading" className="prose">
      <h2 id="about-heading">About</h2>
      <p>
        Great Ear is a free ear-training app for intervals, scale degrees,
        chords and chord progressions. You hear, you name what you heard, and it
        asks more often about what you miss. There are no accounts, ads or
        tracking.
      </p>

      <h3>Ideas welcome</h3>
      <p>
        Great Ear gets better through what the people who practise with it ask
        for: an exercise you'd like, something that sounds or reads wrong, a
        music-theory point that's off, or a bug. Email it to{" "}
        <a href={`mailto:${FEEDBACK_EMAIL}`}>{FEEDBACK_EMAIL}</a>, or, if you
        have a GitHub account, <a href={NEW_ISSUE_URL}>suggest it on GitHub</a>.
      </p>

      <h3>Privacy</h3>
      <p>
        Your settings, stats, progress through the courses and recent answers
        (which decide what to ask more often) are saved in your browser, on your
        device only, and never sent anywhere. Reset stats clears the stats and
        recent answers; your place in a course stays.
      </p>
      <p>
        Safari on iPhones and iPads clears a site's saved data after about a
        week of using Safari without visiting it, so they may start over then.
        Adding the app to the Home Screen (Share, then Add to Home Screen) runs
        it as an app of its own, which WebKit says isn't cleared this way; on an
        iPhone it keeps its own stats, apart from Safari's, so it starts afresh.
      </p>
      <p>
        The site moved to greatear.app in December 2026. Saved data belongs to
        one address, so here everything started afresh, and an app added to the
        Home Screen before the move needs adding again from here.
      </p>
      <p>
        The site's hosting providers keep ordinary access logs for security;
        nothing is used to follow or profile you.
      </p>
      <p>
        If you email feedback, the site's email forwarding passes your message
        to the maintainer. It's used only to reply and to improve the app, and
        isn't shared.
      </p>

      <h3>Source code</h3>
      <p>
        Great Ear is open source: the code is <a href={REPO_URL}>on GitHub</a>,
        under the MIT licence, and the piano samples are under CC BY 3.0,
        credited at the bottom of every page. The licence notices also come with
        the app itself, at <a href="/LICENSE.txt">/LICENSE.txt</a> and{" "}
        <a href="/THIRD-PARTY-NOTICES.txt">/THIRD-PARTY-NOTICES.txt</a>. Please
        report security problems privately, as{" "}
        <a href={SECURITY_URL}>the security policy</a> describes, not in a
        public issue.
      </p>

      <h3>How it's made</h3>
      <p>
        The <a href={MAINTAINER_URL}>maintainer</a> and an AI coding agent build
        it in small, tested steps: the maintainer brings the ideas, and the
        agent writes the code, tests and documentation. Automated checks run on
        pull requests, and AI tools assist with review. The maintainer reviews
        changes and decides when to release. The project is also a way to learn
        this way of working, so the details are below for the curious.
      </p>

      <div className="topics">
        <Topic title="How changes are made">
          <p>Every change, big or small, goes around the same loop:</p>
          <LoopDiagram />
          <ol>
            <li>
              <strong>Start and plan.</strong> A change starts in one of two
              ways: as a GitHub issue, which the agent plans in a live session,
              or hands-on in such a session in a terminal. For anything bigger,
              the plan comes first. It includes a sketch of the screen and
              numbered questions, and nothing is built until they're answered.
            </li>
            <li>
              <strong>Build and try.</strong> The change is made on its own
              branch, tried on a computer and a phone, and adjusted until it
              sounds and feels right.
            </li>
            <li>
              <strong>Verify.</strong> A pull request on GitHub runs the
              automated checks in GitHub Actions, and an AI reviewer can comment
              on it. It can read the code, but can't change it or merge
              anything.
            </li>
            <li>
              <strong>Decide.</strong> The maintainer reviews the change and
              merges it, which builds the app. The newest good build goes to a
              private test copy of the site, so changes merged close together
              may arrive there together.
            </li>
            <li>
              <strong>Release.</strong> The maintainer gives a build that passed
              on the test copy a version number, then puts that exact build into
              use here, as a separate step.
            </li>
          </ol>
          <p>What makes the loop work:</p>
          <ul>
            <li>
              <strong>A human stays in charge.</strong> The agent proposes, and
              the maintainer decides. The agent never merges or releases
              anything, and never loosens its own rules.
            </li>
            <li>
              <strong>Rules the agent reads, enforced by machines.</strong> The
              project's working rules are written down in files the agent reads
              at the start of every session. GitHub enforces the ones that
              matter most: required checks, a protected main branch, and
              permissions the agent doesn't have.
            </li>
            <li>
              <strong>Small batches, fast feedback.</strong> One change per pull
              request, checks that finish in a minute or two, and a try on a
              real phone when it matters.
            </li>
            <li>
              <strong>Trust comes from verification.</strong> Code is accepted
              because tests, checks and a human say it works, not because an AI
              wrote it confidently.
            </li>
            <li>
              <strong>Everything is reversible.</strong> Small changes are easy
              to undo, and any version that was live before can be put back in a
              minute.
            </li>
            <li>
              <strong>Designed around an AI's limits.</strong> The agent's
              context window is limited, so plans, rules and decisions live in
              files and issues it rereads, and each change is kept small enough
              to fit. Checks catch whatever slips.
            </li>
            <li>
              <strong>Decisions are written down,</strong> with the reasons and
              when to look at them again. Neither the maintainer nor the next
              agent session has to guess why something is the way it is.
            </li>
          </ul>
        </Topic>

        <Topic title="Front-end">
          <ul>
            <li>
              <strong>A web app</strong> in TypeScript and React, built with
              Vite. It runs in any modern browser, on a computer or a phone.
            </li>
            <li>
              <strong>A real piano:</strong> recordings of a grand piano, played
              through the browser's Web Audio API with Tone.js, rather than
              synthesised beeps. The sound code loads only when you first press
              Play, so the first page opens quickly.
            </li>
            <li>
              <strong>Music theory from a library:</strong> Tonal works out the
              intervals of each scale, the chords and the note names. Each
              exercise spells notes the way its musicians would:
              <ul>
                <li>
                  Intervals use the simpler name where strict theory gets
                  awkward: F rather than E♯.
                </li>
                <li>Scale degrees follow the key: F♯ major's 7th is E♯.</li>
                <li>
                  Chords are spelled from their root: F♯ augmented's 5th is C𝄪.
                </li>
                <li>
                  Chord progressions name each chord as its key does: the chord
                  on F♯ major's 7th is E♯°.
                </li>
              </ul>
            </li>
            <li>
              <strong>Logic kept apart from the screen.</strong> Questions,
              answers and statistics are plain functions, separate from the
              sound and the interface, which makes them easy to test. An ESLint
              rule makes sure they stay that way.
            </li>
            <li>
              <strong>The look</strong> follows Material Design 3, with neutral
              details so it feels at home on an iPhone too: the system font,
              flat surfaces, native menus, and light and dark mode.
            </li>
            <li>
              <strong>For everyone:</strong> readable contrast, large tap
              targets, and buttons and messages designed to work with a keyboard
              and a screen reader.
            </li>
          </ul>
        </Topic>

        <Topic title="Back-end">
          <p>
            There's no application server. The app is a set of static files, and
            everything happens in your browser.
          </p>
          <ul>
            <li>
              <strong>One small Docker image</strong> serves those files with
              nginx on this site. It contains no build tools and no source code.
            </li>
            <li>
              <strong>A public test copy.</strong> Every merge also goes
              straight to{" "}
              <a href="https://staging.greatear.app">staging.greatear.app</a>,
              where anyone can try what's coming. Cloudflare serves its files
              directly, and this site is planned to move there too. It may be
              broken at times, and it keeps its own stats.
            </li>
            <li>
              <strong>Build once, release the same thing.</strong> Every merge
              builds one image and stores it in GitHub's container registry. The
              newest good image goes to a test copy of its own. A release
              doesn't rebuild anything: it gives that same, tested image a
              version number. Putting it into use here is a separate step, which
              accepts only the exact image that passed on that test copy. Going
              back puts a version that was live before into use again. The
              server keeps only the images in use, and fetches an older one from
              the registry again when it's needed.
            </li>
            <li>
              <strong>Built on GitHub, released separately.</strong> GitHub
              Actions runs the checks, builds the app on GitHub's own machines
              and updates the public test copy. The maintainer puts a tested
              image live on this site separately.
            </li>
            <li>
              <strong>Version information.</strong> The version and build date
              at the bottom of the page come from the running server, so they
              always match what's deployed. The What's new page lists each
              release's changes, from the titles of the merged pull requests,
              which are written to be public.
            </li>
          </ul>
        </Topic>

        <Topic title="Testing">
          <p>
            Testing happens at every stage, and a pull request can only be
            merged once all the automated checks pass.
          </p>
          <ul>
            <li>
              <strong>Unit tests</strong> in Vitest cover the logic: questions,
              answers, keys, timing and statistics, and the script that checks
              the libraries for vulnerabilities. Hundreds of them run in
              seconds.
            </li>
            <li>
              <strong>Browser tests</strong> in Playwright open the app, press
              Play, answer and change settings, on a computer-sized and a
              phone-sized screen. They find buttons and messages by their names
              and wording, as a screen reader would, so restyling a page doesn't
              break them.
            </li>
            <li>
              <strong>Consistent code.</strong> ESLint, Prettier and the
              TypeScript type checker run on every change.
            </li>
            <li>
              <strong>The finished image</strong> is built, started and
              smoke-tested. It must serve the app, report the right version and
              send the right caching headers.
            </li>
            <li>
              <strong>After every deploy,</strong> smoke tests run again:
              against the test copies, and for a release, against this site,
              along with a check that the site's old address still forwards
              here. On the public test copy, they also check every security
              header.
            </li>
            <li>
              <strong>Human testing when needed.</strong> Automated tests check
              which notes are scheduled and when, not how they sound. When a
              change affects what you hear or see, a person tries it on a
              computer and a phone before it goes further.
            </li>
            <li>
              <strong>Tests are never weakened to get a pass.</strong> If a test
              looks wrong, the agent stops and explains why, instead of changing
              it.
            </li>
          </ul>
        </Topic>

        <Topic title="Security">
          <ul>
            <li>
              <strong>Nothing about you.</strong> No accounts, no ads and no
              tracking. What the app saves stays in your browser, as Privacy
              above describes.
            </li>
            <li>
              <strong>A locked-down server.</strong> The container runs without
              administrator rights, with a read-only filesystem and only what it
              needs to serve files. Strict security headers tell the browser to
              load nothing from elsewhere, never to show the app inside another
              site, and to use HTTPS only.{" "}
              <a href="https://developer.mozilla.org/en-US/observatory/analyze?host=greatear.app">
                Mozilla's HTTP Observatory rates the site A+
              </a>
              .
            </li>
            <li>
              <strong>No secrets in code.</strong> Every change is scanned with
              gitleaks for leaked passwords and keys, and code under review
              never gets access to any. Settings that belong to one machine stay
              out of the code and the build.
            </li>
            <li>
              <strong>Few libraries, chosen with care.</strong> Each one is
              pinned to an exact version, and a new version is taken only once
              it's been out for a couple of weeks. The npm audit tool checks
              them all for known vulnerabilities and verified signatures. A
              serious finding fails the checks, unless no fix can be taken yet
              and it's accepted on the record, with the reason.
            </li>
            <li>
              <strong>Updates go through review.</strong> Dependabot proposes
              library updates as pull requests, which pass the same checks and a
              human review. A new version waits two weeks after its release,
              unless it fixes a security problem; a security fix in what this
              site serves goes live promptly. GitHub Actions steps and Docker
              base images are pinned to exact versions too.
            </li>
            <li>
              <strong>Least privilege everywhere.</strong> Each automated step
              gets only the permissions it needs. Deploying to this site can do
              one thing only: put a given, checked version in place. The key
              that updates the public test copy can't change anything else, and
              only the upload step gets it, not the steps that build the app.
            </li>
            <li>
              <strong>Mistakes are written down.</strong> Every security
              incident and near miss goes into a log, with what changed
              afterwards. So far:
              <ul>
                <li>
                  A script run by the agent handed a personal GitHub token to
                  the build tools it started. A side agent watching the session
                  caught it. Within minutes, the script was changed to remove
                  the token first, and the token was revoked.
                </li>
                <li>
                  A risky firewall change was caught by a second AI review
                  before it was applied.
                </li>
                <li>
                  A login setting on a server was more open than it needed to
                  be. It was tightened.
                </li>
                <li>
                  The What's new page nearly listed the names of internal
                  machines. A check before the release caught it, and the filter
                  now covers the whole class.
                </li>
                <li>
                  The agent proposed keeping a key on the build machines that
                  could have started a deployment of this site, not only the
                  task it was meant for. It caught this itself, before anything
                  was set up, and the plan was dropped.
                </li>
                <li>
                  An app installed for code review had permission to start the
                  workflows that release and deploy the site, which are meant to
                  be started only by the maintainer. Nothing shows it ever did;
                  those workflows now refuse to run for anyone else.
                </li>
              </ul>
            </li>
            <li>
              <strong>Separate roles.</strong> During development, the agent
              works inside a virtual machine, kept apart from the maintainer's
              own files. Only a person can release to this site.
            </li>
          </ul>
        </Topic>

        <Topic title="In numbers">
          <InNumbers />
        </Topic>
      </div>
    </section>
  );
}
