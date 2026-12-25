import { ExerciseIcon } from "./ExerciseIcons";
import { InstallTip } from "./InstallTip";
import { ROUTE_PATHS } from "./route";

const EXERCISES = [
  {
    route: "intervals",
    title: "Intervals",
    description: "Hear the distance between two notes.",
  },
  {
    route: "chords",
    title: "Chords",
    description: "Identify the type of chord you hear.",
  },
  {
    route: "progressions",
    title: "Chord progressions",
    description: "Name the chords in order.",
  },
  {
    route: "degrees",
    title: "Scale degrees",
    description: "Find a note’s place in the key.",
  },
  {
    route: "melodies",
    title: "Melodies",
    description: "Play back a short tune.",
  },
  {
    route: "memory",
    title: "Musical memory",
    description: "Spot which note changed.",
  },
] as const;

export function Home() {
  return (
    <section aria-labelledby="exercises-heading">
      <InstallTip />
      <h2 id="exercises-heading">Choose an exercise</h2>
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
