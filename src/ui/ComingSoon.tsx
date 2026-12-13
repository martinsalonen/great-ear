import { FEEDBACK_EMAIL } from "./links";

/** Keep ideas separate from the exercises a learner can play now. */
export function ComingSoon() {
  return (
    <section className="coming-soon" aria-labelledby="coming-soon-heading">
      <h2 id="coming-soon-heading">Coming soon</h2>
      <ul role="list">
        <li>
          <strong>Melodies</strong>
          Hear a short tune, then tap the notes in order.
        </li>
        <li>
          <strong>Musical memory</strong>
          Hear a tune twice and pick the note that changed.
        </li>
        <li>
          <strong>Tuning</strong>
          Decide whether the second note is higher, lower or the same pitch as
          the first.
        </li>
        <li>
          <strong>Scales</strong>
          Hear a scale going up and down, then name it.
        </li>
        <li>
          <strong>Rhythm</strong>
          Listen to a short rhythm, then tap it back.
        </li>
      </ul>
      <p>
        <strong>And more…</strong> What would you like to practise?
        <br />
        <a
          href={`mailto:${FEEDBACK_EMAIL}?subject=Great%20Ear%20exercise%20idea`}
        >
          Send your idea by email
        </a>
      </p>
    </section>
  );
}
