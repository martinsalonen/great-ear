import {
  ChordsIcon,
  DegreesIcon,
  IntervalsIcon,
  ProgressionsIcon,
} from "./ExerciseIcons";
import { InstallTip } from "./InstallTip";
import { ROUTE_HASHES } from "./route";

const EXERCISES = [
  {
    route: "intervals",
    title: "Intervals",
    description: "How far apart are the two notes?",
    Icon: IntervalsIcon,
  },
  {
    route: "chords",
    title: "Chords",
    description: "Major, minor or something else?",
    Icon: ChordsIcon,
  },
  {
    route: "progressions",
    title: "Chord progressions",
    description: "Which chords did you hear, and in what order?",
    Icon: ProgressionsIcon,
  },
  {
    route: "degrees",
    title: "Functional ear training",
    description: "Which scale degree do you hear?",
    Icon: DegreesIcon,
  },
] as const;

export function Home() {
  return (
    <section aria-labelledby="exercises-heading">
      <InstallTip />
      <h2 id="exercises-heading">Exercises</h2>
      <ul className="exercises" role="list">
        {EXERCISES.map(({ route, title, description, Icon }) => (
          <li key={route}>
            <a
              className={`exercise exercise-${route}`}
              href={ROUTE_HASHES[route]}
            >
              <svg viewBox="0 0 80 80" aria-hidden="true" strokeLinecap="round">
                <Icon />
              </svg>
              <span>
                <strong className="exercise-title">{title}</strong>
                {description}
              </span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
