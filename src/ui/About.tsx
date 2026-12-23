import { OfflineStatus } from "./OfflineStatus";
import { FEEDBACK_EMAIL, NEW_ISSUE_URL, REPO_URL, SECURITY_URL } from "./links";

/**
 * What the app is, privacy and where the source is. It's a public page: no
 * hostnames except the site's own public ones, no servers or network details.
 */
export function About() {
  return (
    <section aria-labelledby="about-heading" className="prose">
      <h2 id="about-heading">About</h2>
      <p>
        Great Ear is a free ear-training app for intervals, scale degrees,
        chords, chord progressions, melodies and musical memory. Name what you
        hear, tap a tune back or find the note that changed. There are no
        accounts, ads or tracking.
      </p>

      {__OFFLINE__ && <OfflineStatus />}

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
      {__OFFLINE__ && (
        <p>
          So that it opens without a connection, the app also saves itself in
          your browser: its own files and piano sounds, about 1.1 MB. It looks
          for a new version when you open it or come back to it. When you tap
          Update, this tab briefly remembers how long to wait before starting an
          exercise. Clearing the site's data in your browser deletes all of
          this, your stats included.
        </p>
      )}
      <p>
        Safari on iPhones and iPads clears a site's saved data after about a
        week of using Safari without visiting it, so they may start over then.
        Adding the app to the Home Screen (Share, then Add to Home Screen) runs
        it as an app of its own, which WebKit says isn't cleared this way; on an
        iPhone it keeps its own stats, apart from Safari's, so it starts afresh.
      </p>
      <p>
        The site's hosting providers keep ordinary access logs for security.
        These can include the page you open, such as Intervals. Nothing is used
        to follow or profile you.
      </p>
      <p>
        If you email feedback, the site's email forwarding passes your message
        to the maintainer. It's used only to reply and to improve the app, and
        isn't shared.
      </p>

      <h3>Source code</h3>
      <p>
        Great Ear is open source: the code is <a href={REPO_URL}>on GitHub</a>,
        under the AGPLv3 licence. Anyone can use and change it. Whoever shares a
        changed version, or runs one for others, has to share its source under
        the same licence. The Great Ear name and logo aren't included. The piano
        samples are under CC BY 3.0, credited at the bottom of every page.
      </p>
      <p>
        The notices also come with the app itself:{" "}
        <a href="/LICENSE.txt">the licence</a>,{" "}
        <a href="/TRADEMARKS.txt">the name and logo</a>,{" "}
        <a href="/THIRD-PARTY-NOTICES.txt">the piano samples and more</a>, and{" "}
        <a href="/THIRD-PARTY-LIBRARIES.txt">the libraries</a>.
      </p>
      <p>
        Please report security problems privately, as{" "}
        <a href={SECURITY_URL}>the security policy</a> describes, not in a
        public issue.
      </p>
    </section>
  );
}
