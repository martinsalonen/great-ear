import { useEffect, useRef, useState } from "react";
import {
  DIRECTIONS,
  INTERVALS,
  OCTAVES,
  TONICS,
  intervalLabel,
  type DirectionMode,
  type IntervalQuestion,
  type Key,
  type Tonic,
} from "../core/intervals";
import {
  answerQuestion,
  changeKey,
  changeMode,
  nextQuestion,
  startQuiz,
  totals,
  type IntervalTally,
  type QuizState,
} from "../core/quiz";
import { melodicEvents } from "../core/schedule";
import { accuracy } from "../core/stats";
import { audioModule } from "./audioModule";

type Sound = "idle" | "loading" | "ready" | "error";

const MODES: { value: DirectionMode; label: string }[] = [
  { value: "ascending", label: "Ascending" },
  { value: "descending", label: "Descending" },
  { value: "both", label: "Both" },
];

/** "F#" → "F♯", "Bb" → "B♭": note names as they're printed. */
function displayNote(name: string): string {
  return name.charAt(0) + name.slice(1).replace(/#/g, "♯").replace(/b/g, "♭");
}

function instructions(mode: DirectionMode, tonic: Tonic): string {
  const t = displayNote(tonic);
  switch (mode) {
    case "ascending":
      return `Listen to ${t}, then a higher note of ${t} major, and name the interval.`;
    case "descending":
      return `Listen to a note of ${t} major, then down to ${t}, and name the interval.`;
    case "both":
      return `Listen to two notes, going up from ${t} or down to it, and name the interval.`;
  }
}

const OCTAVE_LABELS: Record<Key["octave"], string> = {
  2: "2 (low)",
  3: "3",
  4: "4 (from middle C)",
};

const DIRECTION_LABELS = { ascending: "Ascending", descending: "Descending" };

/** "3 of 4 (75%)", or a dash before the first answer. */
function tallyText({ answered, correct }: IntervalTally): string {
  if (!answered) return "–";
  return `${correct} of ${answered} (${accuracy(correct, answered)}%)`;
}

/** "E4" → "E": the note letter (and accidental) without the octave. */
function pitchClass(note: string): string {
  return note.replace(/-?\d+$/, "");
}

/** Plays the question and returns how long it lasts, in seconds. */
async function playQuestion(question: IntervalQuestion): Promise<number> {
  const { loadPiano } = await audioModule();
  const piano = await loadPiano();
  const events = melodicEvents(question);
  piano.play(events);
  return Math.max(...events.map((event) => event.time + event.duration));
}

export function IntervalQuiz() {
  const [quiz, setQuiz] = useState<QuizState>(() => startQuiz());
  // Answers stay disabled until the current question has been heard.
  const [heard, setHeard] = useState(false);
  const [sound, setSound] = useState<Sound>("idle");
  // Play, Replay and Next wait while a question sounds, so clicks can't
  // layer several playbacks on top of each other.
  const [playing, setPlaying] = useState(false);
  const playingTimer = useRef<number | undefined>(undefined);

  // Leaving the page mid-question mustn't leave a timer behind.
  useEffect(() => () => window.clearTimeout(playingTimer.current), []);

  async function play(question: IntervalQuestion) {
    if (sound !== "ready") setSound("loading");
    setPlaying(true);
    try {
      const seconds = await playQuestion(question);
      setSound("ready");
      setHeard(true);
      window.clearTimeout(playingTimer.current);
      playingTimer.current = window.setTimeout(
        () => setPlaying(false),
        seconds * 1000,
      );
    } catch {
      setSound("error");
      setPlaying(false);
    }
  }

  function changeDirection(mode: DirectionMode) {
    const state = changeMode(quiz, mode);
    // A replaced question hasn't been heard yet.
    if (state.question !== quiz.question) setHeard(false);
    setQuiz(state);
  }

  function changeKeyTo(key: Key) {
    const state = changeKey(quiz, key);
    if (state.question !== quiz.question) setHeard(false);
    setQuiz(state);
  }

  function next() {
    const state = nextQuestion(quiz);
    setQuiz(state);
    setHeard(false);
    void play(state.question);
  }

  const { mode, key, question, tally, lastResult } = quiz;
  const total = totals(tally);
  const asked = `${intervalLabel(question.interval)}, ${question.direction}`;
  // The notes in the order they were played, e.g. "E → C" going down.
  const notes = melodicEvents(question)
    .map((event) => displayNote(pitchClass(event.note)))
    .join(" → ");

  return (
    <section aria-labelledby="quiz-heading">
      <h2 id="quiz-heading">Intervals</h2>

      <fieldset className="direction" disabled={playing}>
        <legend>Direction</legend>
        {MODES.map(({ value, label }) => (
          <label key={value}>
            <input
              type="radio"
              name="direction"
              value={value}
              checked={mode === value}
              onChange={() => changeDirection(value)}
            />
            {label}
          </label>
        ))}
      </fieldset>

      <fieldset className="key-picker" disabled={playing}>
        <legend>Key</legend>
        <label>
          Tonic
          <select
            value={key.tonic}
            onChange={(event) => {
              const tonic = TONICS.find((t) => t === event.target.value);
              if (tonic) changeKeyTo({ ...key, tonic });
            }}
          >
            {TONICS.map((tonic) => (
              <option key={tonic} value={tonic}>
                {displayNote(tonic)} major
              </option>
            ))}
          </select>
        </label>
        <label>
          Octave
          <select
            value={key.octave}
            onChange={(event) => {
              const octave = OCTAVES.find(
                (o) => o === Number(event.target.value),
              );
              if (octave) changeKeyTo({ ...key, octave });
            }}
          >
            {OCTAVES.map((octave) => (
              <option key={octave} value={octave}>
                {OCTAVE_LABELS[octave]}
              </option>
            ))}
          </select>
        </label>
      </fieldset>

      <p>{instructions(mode, key.tonic)}</p>

      <div className="controls">
        <button
          type="button"
          onClick={() => void play(question)}
          disabled={playing}
        >
          {heard ? "Replay" : "Play"}
        </button>
        {lastResult && (
          <button type="button" onClick={next} disabled={playing}>
            Next
          </button>
        )}
      </div>

      {sound === "loading" && <p role="status">Loading piano…</p>}
      {sound === "error" && (
        <p role="alert">
          Couldn't load the piano sounds. Check your connection and try again.
        </p>
      )}

      <div className="answers" role="group" aria-label="Answers">
        {INTERVALS.map(({ name, label }) => (
          <button
            key={name}
            type="button"
            onClick={() => setQuiz(answerQuestion(quiz, name))}
            disabled={!heard || lastResult !== null}
            aria-pressed={lastResult?.chosen === name}
          >
            {label}
          </button>
        ))}
      </div>

      {lastResult && (
        <p role="status" className={lastResult.correct ? "correct" : "wrong"}>
          {lastResult.correct
            ? `Correct: ${asked} (${notes})`
            : `Not quite: it was ${asked} (${notes}). You chose ${intervalLabel(lastResult.chosen)}.`}
        </p>
      )}

      <h3>This session</h3>
      <p data-testid="totals">
        {total.answered} answered, {total.correct} correct (
        {accuracy(total.correct, total.answered)}%)
      </p>
      <table>
        <thead>
          <tr>
            <th scope="col">Interval</th>
            {DIRECTIONS.map((direction) => (
              <th key={direction} scope="col">
                {DIRECTION_LABELS[direction]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {INTERVALS.map(({ name, label }) => (
            <tr key={name}>
              <th scope="row">{label}</th>
              {DIRECTIONS.map((direction) => (
                <td key={direction}>{tallyText(tally[direction][name])}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
