import { intervalLabel, type IntervalQuestion } from "../core/intervals";
import { questionEvents } from "../core/schedule";
import { intervalNote, type LabelMode } from "./intervalLabels";

function Gear() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M10 2h4l.6 2.5 1.8.8 2.2-1.3 2 2.2-1.1 2.3.8 1.8L23 11v3l-2.7.5-.8 1.9 1.1 2-2.2 2.2-2-1.1-1.9.8L14 23h-4l-.5-2.7-1.9-.8-2 1.1-2.2-2.2 1.1-2-.8-1.9L1 14v-3l2.7-.7.8-1.8-1.1-2.3L5.5 4l2.1 1.3 1.8-.8Z" />
      <circle cx="12" cy="12.3" r="3.5" />
    </svg>
  );
}

// The same two ribbons for every question, independent of the pitches.
function ribbon(count: number, coral: boolean) {
  return Array.from({ length: count }, (_, n) => {
    const k = n / (count - 1);
    const points = Array.from({ length: 85 }, (_, i) => {
      const x = i / 84;
      const turn = Math.PI / 2 + (2 * Math.PI * (x - 0.35)) / 0.46;
      const amplitude = Math.sin(Math.PI * x) ** 0.95 * 0.82;
      const displacement = coral
        ? (0.3 + 0.3 * k) * Math.sin(turn + 0.9 + k * 0.8)
        : (0.42 + 0.58 * k) * Math.sin(turn - 1.15 * (1 - k));
      return (
        (x * 360).toFixed(2) +
        "," +
        (90 - 90 * amplitude * displacement).toFixed(2)
      );
    });
    return <polyline key={n} points={points.join(" ")} />;
  });
}
const jade = ribbon(24, false);
const copper = ribbon(15, true);

export function ListeningWave({ active }: { active: boolean }) {
  return (
    <div className="ribbons" aria-hidden="true">
      <svg
        viewBox="0 0 360 180"
        preserveAspectRatio="none"
        className={active ? "listening-wave active" : "listening-wave"}
      >
        <g stroke="var(--primary)" strokeOpacity=".62">
          {jade}
        </g>
        <g className="coral" stroke="var(--chords-ink)" strokeOpacity=".7">
          {copper}
        </g>
      </svg>
    </div>
  );
}

export function IntervalReadout({
  pair,
  labels,
  lit,
}: {
  pair: IntervalQuestion;
  labels: LabelMode;
  lit: number[];
}) {
  const events = questionEvents(pair);
  const distance = Math.abs(events[1]!.midi - events[0]!.midi);
  const low = Math.min(events[0]!.midi, events[1]!.midi);
  const direction =
    pair.direction === "descending"
      ? "down"
      : pair.direction === "ascending"
        ? "up"
        : "together";
  function pitch(index: number) {
    const { midi, note } = events[index]!;
    const label = intervalNote(midi - low, labels, pair.root, note);
    return (
      <span
        className="pitch"
        data-low={midi === low}
        data-on={lit.includes(midi)}
      >
        <b>{note.replaceAll("#", "♯").replaceAll("b", "♭")}</b>
        <span>
          {label.name} {label.number}
        </span>
      </span>
    );
  }
  return (
    <div className="interval-readout">
      {pitch(0)}
      <span className="distance">
        <strong>
          {intervalLabel(pair.interval)}{" "}
          <i aria-hidden="true">
            {direction === "down" ? "↘" : direction === "up" ? "↗" : "↕"}
          </i>
        </strong>
        <span>
          {distance} {distance === 1 ? "semitone" : "semitones"} {direction}
        </span>
      </span>
      {pitch(1)}
    </div>
  );
}

export function Verdict({
  correct,
  description,
  points,
  listen,
}: {
  correct?: boolean;
  description: string;
  points?: number;
  listen?: () => void;
}) {
  return (
    <div className="verdict" data-correct={correct}>
      <div className="verdict-line">
        {listen ? (
          <button
            className="try-example"
            type="button"
            onClick={listen}
            aria-label="Hear an example"
          >
            <svg
              viewBox="0 0 28 28"
              aria-hidden="true"
              fill="none"
              stroke="white"
              strokeWidth="2"
              strokeLinecap="round"
            >
              <circle cx="14" cy="14" r="14" stroke="none" fill="#006b67" />
              <path d="M7 12v4h3l4 4V8l-4 4Z" fill="white" />
              <path d="M17 11a4 4 0 0 1 0 6M20 9a7 7 0 0 1 0 10" />
            </svg>
            {description}
          </button>
        ) : (
          <strong>
            <span aria-hidden="true">{correct ? "✓" : "×"}</span>
            {description}
          </strong>
        )}
        {points !== undefined ? (
          <b>
            {points > 0 ? "+" : "−"}
            {Math.abs(points)} {Math.abs(points) === 1 ? "point" : "points"}
          </b>
        ) : correct === undefined ? (
          <span>Not scored</span>
        ) : null}
      </div>
    </div>
  );
}

export function PracticeTools({
  open,
}: {
  open: (panel: "stats" | "settings") => void;
}) {
  return (
    <>
      {" "}
      <button
        className="practice-gear"
        type="button"
        aria-label="Settings"
        onClick={() => open("settings")}
        aria-haspopup="dialog"
      >
        <Gear />
      </button>
      <button
        type="button"
        className="practice-gear stats-icon"
        aria-label="Your stats"
        aria-haspopup="dialog"
        onClick={() => open("stats")}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path d="M4 20V12m8 8V4m8 16V9" />
        </svg>
      </button>
    </>
  );
}
