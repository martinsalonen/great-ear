import { ExerciseIcon } from "./ExerciseIcons";
import { InstallTip } from "./InstallTip";
import { ROUTE_PATHS } from "./route";

const EXERCISES = [
  {
    route: "intervals",
    title: "Intervals",
    description: "How far apart are the two notes?",
  },
  {
    route: "chords",
    title: "Chords",
    description: "Major, minor or something else?",
  },
  {
    route: "progressions",
    title: "Chord progressions",
    description: "Which chords did you hear, and in what order?",
  },
  {
    route: "degrees",
    title: "Functional ear training",
    description: "Which scale degree do you hear?",
  },
  {
    route: "melodies",
    title: "Melodies",
    description: "Hear a short tune, then tap the notes in order.",
  },
  {
    route: "memory",
    title: "Musical memory",
    description:
      "Hear two versions of a tune and tap the position of the note that changed.",
  },
] as const;

export function Home() {
  return (
    <section aria-labelledby="exercises-heading">
      <InstallTip />
      <h2 id="exercises-heading">Exercises</h2>
      <ul className="exercises" role="list">
        {EXERCISES.map(({ route, title, description }) => (
          <li key={route}>
            <a
              className={`exercise exercise-${route}`}
              href={ROUTE_PATHS[route]}
            >
              <ExerciseIcon exercise={route} />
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
