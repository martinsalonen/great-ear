import { useEffect, useRef, useState } from "react";
import {
  ALL_INTERVALS,
  DIRECTIONS,
  OCTAVES,
  SCALE_INTERVALS,
  SCALE_TONICS,
  SCALES,
  intervalLabel,
  intervalQuestion,
  type DirectionMode,
  type IntervalName,
  type IntervalQuestion,
  type Key,
  type Scale,
  type Tonic,
} from "../core/intervals";
import {
  answerQuestion,
  changeKey,
  changeMode,
  changeRotation,
  changeScale,
  nextQuestion,
  ROTATIONS,
  startQuiz,
  totals,
  type IntervalTally,
  type QuizState,
  type Rotation,
  type Rotations,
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

const SCALE_LABELS: Record<Scale, string> = {
  major: "Major",
  minor: "Natural minor",
};

const MODE_SUMMARY: Record<DirectionMode, string> = {
  ascending: "ascending",
  descending: "descending",
  both: "both directions",
};

const ROTATION_LABELS: Record<string, string> = {
  manual: "Never",
  1: "Every question",
  5: "Every 5 questions",
  10: "Every 10 questions",
  20: "Every 20 questions",
};

function parseRotation(value: string): Rotation | undefined {
  return ROTATIONS.find((rotation) => String(rotation) === value);
}

/** The settings panel starts open on a wide screen, folded on a phone. */
function wideScreen(): boolean {
  return window.matchMedia("(min-width: 40rem)").matches;
}

function instructions(mode: DirectionMode, tonic: Tonic, scale: Scale): string {
  const t = displayNote(tonic);
  switch (mode) {
    case "ascending":
      return `Listen to ${t}, then a higher note of ${t} ${scale}, and name the interval.`;
    case "descending":
      return `Listen to a note of ${t} ${scale}, then down to ${t}, and name the interval.`;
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

/** The notes in the order they're played, e.g. "E → C" going down. */
function notesText(question: IntervalQuestion): string {
  return melodicEvents(question)
    .map((event) => displayNote(pitchClass(event.note)))
    .join(" → ");
}

/** The mark on an answer once it's answered: ✓ right, ✗ your wrong pick. */
function answerMark(
  name: IntervalName,
  asked: IntervalName,
  chosen: IntervalName,
): string | null {
  if (name === asked) return "✓";
  if (name === chosen) return "✗";
  return null;
}

/**
 * What the "Playing" line says: the interval and its notes, or for the
 * interval asked just "the one asked", as the feedback already shows its
 * notes.
 */
function playingText(
  playing: IntervalQuestion,
  question: IntervalQuestion,
): string {
  const label = intervalLabel(playing.interval);
  if (playing.interval === question.interval) return `${label}, the one asked`;
  return `${label} (${notesText(playing)})`;
}

/**
 * Plays the question and returns how long it lasts, in seconds. Returns
 * null without playing if `left` was aborted while the piano loaded.
 */
async function playQuestion(
  question: IntervalQuestion,
  left: AbortSignal,
): Promise<number | null> {
  const { loadPiano } = await audioModule();
  const piano = await loadPiano();
  // The first load can take a while; by then the quiz may be gone.
  if (left.aborted) return null;
  const events = melodicEvents(question);
  piano.play(events);
  return Math.max(...events.map((event) => event.time + event.duration));
}

export function IntervalQuiz() {
  const [quiz, setQuiz] = useState<QuizState>(() => startQuiz());
  // Answers stay disabled until the current question has been heard.
  const [heard, setHeard] = useState(false);
  const [sound, setSound] = useState<Sound>("idle");
  // What's sounding now, or null. The settings wait while something sounds.
  // Play, Replay, Next and the answers don't: the piano stops one playback
  // before it starts the next, so they never layer.
  const [playing, setPlaying] = useState<IntervalQuestion | null>(null);
  const busy = playing !== null;
  const playingTimer = useRef<number | undefined>(undefined);
  const [settingsOpen, setSettingsOpen] = useState(wideScreen);

  // Aborted when the quiz leaves the screen. The effect below makes a new
  // one each time the quiz appears, as React's StrictMode (in development)
  // mounts it, unmounts it and mounts it again.
  const left = useRef(new AbortController());

  // Leaving the page mid-question mustn't leave a timer or sound behind.
  useEffect(() => {
    const controller = new AbortController();
    left.current = controller;
    return () => {
      controller.abort();
      window.clearTimeout(playingTimer.current);
      // Errors loading the audio module show up on the next Play.
      void audioModule().then(
        ({ stopPiano }) => stopPiano(),
        () => undefined,
      );
    };
  }, []);

  async function play(question: IntervalQuestion) {
    // An earlier playback's timer mustn't end this one while it loads.
    window.clearTimeout(playingTimer.current);
    if (sound !== "ready") setSound("loading");
    setPlaying(question);
    try {
      const seconds = await playQuestion(question, left.current.signal);
      if (seconds === null) return;
      setSound("ready");
      setHeard(true);
      window.clearTimeout(playingTimer.current);
      playingTimer.current = window.setTimeout(
        () => setPlaying(null),
        seconds * 1000,
      );
    } catch {
      setSound("error");
      setPlaying(null);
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

  function changeScaleTo(scale: Scale) {
    const state = changeScale(quiz, scale);
    if (state.question !== quiz.question) setHeard(false);
    setQuiz(state);
  }

  function changeRotationTo(rotation: Partial<Rotations>) {
    setQuiz(changeRotation(quiz, rotation));
  }

  /**
   * After an answer: plays another interval from the same note, in the
   * same direction, to compare with the one asked.
   */
  function hear(interval: IntervalName) {
    void play(intervalQuestion(question.root, interval, question.direction));
  }

  function next() {
    const state = nextQuestion(quiz);
    setQuiz(state);
    setHeard(false);
    void play(state.question);
  }

  const { mode, key, scale, rotation, autoChange } = quiz;
  const { question, tally, lastResult } = quiz;
  const keyName = `${displayNote(key.tonic)} ${scale}`;
  // The stats show the current scale's intervals, and any other interval
  // answered earlier in the session.
  const statsRows = ALL_INTERVALS.filter(
    (interval) =>
      SCALE_INTERVALS[scale].includes(interval) ||
      DIRECTIONS.some((direction) => tally[direction][interval.name].answered),
  );
  const total = totals(tally);
  const asked = `${intervalLabel(question.interval)}, ${question.direction}`;
  const notes = notesText(question);
  const from = displayNote(pitchClass(question.root));

  return (
    <section aria-labelledby="quiz-heading">
      <h2 id="quiz-heading">Intervals</h2>

      <details
        className="settings"
        open={settingsOpen}
        onToggle={(event) => setSettingsOpen(event.currentTarget.open)}
      >
        <summary>
          Settings{" "}
          <span className="settings-summary">
            {keyName} · octave {key.octave} · {MODE_SUMMARY[mode]}
          </span>
        </summary>
        <fieldset className="direction" disabled={busy}>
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

        <fieldset className="key-picker" disabled={busy}>
          <legend>Key</legend>
          <label>
            Tonic
            <select
              value={key.tonic}
              onChange={(event) => {
                const tonic = SCALE_TONICS[scale].find(
                  (t) => t === event.target.value,
                );
                if (tonic) changeKeyTo({ ...key, tonic });
              }}
            >
              {SCALE_TONICS[scale].map((tonic) => (
                <option key={tonic} value={tonic}>
                  {displayNote(tonic)} {scale}
                </option>
              ))}
            </select>
          </label>
          <label>
            Scale
            <select
              value={scale}
              onChange={(event) => {
                const chosen = SCALES.find((s) => s === event.target.value);
                if (chosen) changeScaleTo(chosen);
              }}
            >
              {SCALES.map((s) => (
                <option key={s} value={s}>
                  {SCALE_LABELS[s]}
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

        <fieldset className="key-picker" disabled={busy}>
          <legend>Change automatically</legend>
          {(["key", "octave"] as const).map((what) => (
            <label key={what}>
              {what === "key" ? "Key changes" : "Octave changes"}
              <select
                value={String(rotation[what])}
                onChange={(event) => {
                  const chosen = parseRotation(event.target.value);
                  if (chosen !== undefined) {
                    changeRotationTo({ [what]: chosen });
                  }
                }}
              >
                {ROTATIONS.map((r) => (
                  <option key={r} value={String(r)}>
                    {ROTATION_LABELS[String(r)]}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </fieldset>
      </details>

      <p>{instructions(mode, key.tonic, scale)}</p>

      {autoChange && (
        <p role="status" className="announcement">
          {autoChange === "key"
            ? `New key: ${keyName}.`
            : autoChange === "octave"
              ? `New octave: ${key.octave}.`
              : `New key and octave: ${keyName}, octave ${key.octave}.`}
        </p>
      )}

      <div className="controls">
        <button
          type="button"
          className={heard ? "tonal" : "filled"}
          onClick={() => void play(question)}
        >
          {heard ? "Replay" : "Play"}
        </button>
        {lastResult && (
          <button type="button" className="filled" onClick={next}>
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
        {SCALE_INTERVALS[scale].map(({ name, label }) => {
          // Once answered, the answers play their interval instead. The
          // marks are hidden from screen readers, which get the feedback
          // below in words, and the buttons keep their names.
          const mark =
            lastResult &&
            answerMark(name, question.interval, lastResult.chosen);
          return (
            <button
              key={name}
              type="button"
              className={
                mark === "✓"
                  ? "answer right"
                  : mark === "✗"
                    ? "answer picked"
                    : "answer"
              }
              onClick={() =>
                lastResult ? hear(name) : setQuiz(answerQuestion(quiz, name))
              }
              disabled={!heard}
              aria-pressed={lastResult?.chosen === name}
            >
              {label}
              {mark && (
                <span className="mark" aria-hidden="true">
                  {" "}
                  {mark}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {lastResult && (
        <p role="status" className={lastResult.correct ? "correct" : "wrong"}>
          {lastResult.correct
            ? `Correct: ${asked} (${notes})`
            : `Not quite: it was ${asked} (${notes}). You chose ${intervalLabel(lastResult.chosen)}.`}
        </p>
      )}
      {lastResult && (
        <>
          <p className="hint">
            Tap an interval to hear it{" "}
            {question.direction === "ascending" ? "up from" : "down to"} {from}.
          </p>
          {/* Always there, so the page doesn't jump as sounds start and end. */}
          <p role="status" className="now-playing">
            {playing && `Playing: ${playingText(playing, question)}`}
          </p>
        </>
      )}

      <h3>This session</h3>
      <p data-testid="totals">
        {total.answered} answered, {total.correct} correct (
        {accuracy(total.correct, total.answered)}%)
      </p>
      <div className="stats">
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
            {statsRows.map(({ name, label }) => (
              <tr key={name}>
                <th scope="row">{label}</th>
                {DIRECTIONS.map((direction) => (
                  <td key={direction}>{tallyText(tally[direction][name])}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
