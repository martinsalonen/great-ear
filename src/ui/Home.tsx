import { InstallTip } from "./InstallTip";
import { ROUTE_HASHES } from "./route";
import { UpdateButton } from "./UpdateButton";

interface Exercise {
  title: string;
  description: string;
  /** The page's link; exercises without one are still to come. */
  href?: string;
}

const EXERCISES: Exercise[] = [
  {
    title: "Intervals",
    description:
      "Hear two notes, one after the other, and name the interval between them.",
    href: ROUTE_HASHES.intervals,
  },
  {
    title: "Chords",
    description:
      "Hear a chord and name its quality: major, minor, diminished and more.",
    href: ROUTE_HASHES.chords,
  },
  {
    title: "Chord progressions",
    description:
      "Hear a short progression in a key and name its chords, such as I–IV–V–I.",
    href: ROUTE_HASHES.progressions,
  },
  {
    title: "Functional ear training",
    description:
      "Hear a cadence that sets the key, then a note, and name its scale degree.",
    href: ROUTE_HASHES.degrees,
  },
];

/** The start page: every exercise, with the ones still to come marked. */
export function Home() {
  return (
    <section aria-labelledby="exercises-heading">
      <InstallTip />
      <div className="exercises-title">
        <h2 id="exercises-heading">Exercises</h2>
        {__OFFLINE__ && <UpdateButton />}
      </div>
      <ul className="exercises">
        {EXERCISES.map(({ title, description, href }) => (
          <li key={title}>
            {href ? (
              <a className="exercise" href={href}>
                <span className="exercise-title">{title}</span>
                <span>{description}</span>
              </a>
            ) : (
              <div className="exercise soon">
                <span className="exercise-title">
                  {title} <span className="badge">Coming soon</span>
                </span>
                <span>{description}</span>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
