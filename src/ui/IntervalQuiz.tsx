import { useEffect, useRef, useState } from "react";
import {
  INTERVALS,
  intervalLabel,
  type IntervalQuestion,
} from "../core/intervals";
import {
  answerQuestion,
  intervalAccuracy,
  nextQuestion,
  startQuiz,
  totals,
  type QuizState,
} from "../core/quiz";
import { melodicEvents } from "../core/schedule";
import { accuracy } from "../core/stats";

type Sound = "idle" | "loading" | "ready" | "error";

/** "E4" → "E": the note letter (and accidental) without the octave. */
function pitchClass(note: string): string {
  return note.replace(/-?\d+$/, "");
}

/**
 * The audio module, with Tone.js, is a separate file that isn't part of the
 * first page load. The page fetches it in the background right after it
 * appears, so that by the first click it's already there. Then the click
 * reaches Tone.start() without waiting on the network, which Safari on
 * iPhone needs before it allows sound.
 */
function audioModule() {
  return import("../audio/piano");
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

  useEffect(() => {
    void audioModule().catch(() => {
      // Fetched again on the first click, which reports any error.
    });
    return () => window.clearTimeout(playingTimer.current);
  }, []);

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

  function next() {
    const state = nextQuestion(quiz);
    setQuiz(state);
    setHeard(false);
    void play(state.question);
  }

  const { question, tally, lastResult } = quiz;
  const total = totals(tally);
  const asked = intervalLabel(question.interval);
  const notes = `${pitchClass(question.root)} → ${pitchClass(question.top)}`;

  return (
    <section aria-labelledby="quiz-heading">
      <h2 id="quiz-heading">Ascending intervals from C</h2>
      <p>
        Listen to two notes, C and a higher note of C major, then name the
        interval.
      </p>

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
            <th scope="col">Answered</th>
            <th scope="col">Correct</th>
            <th scope="col">Accuracy</th>
          </tr>
        </thead>
        <tbody>
          {INTERVALS.map(({ name, label }) => (
            <tr key={name}>
              <th scope="row">{label}</th>
              <td>{tally[name].answered}</td>
              <td>{tally[name].correct}</td>
              <td>
                {tally[name].answered
                  ? `${intervalAccuracy(tally, name)}%`
                  : "–"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
