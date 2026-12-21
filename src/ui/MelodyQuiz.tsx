import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { DEGREE_INFO, keyName } from "../core/degrees";
import {
  MELODY_DEGREES,
  melodyLabel,
  melodyStep,
  type MelodyDegree,
} from "../core/melodies";
import { melodyCourseComplete } from "../core/melodyProgress";
import {
  canEnter,
  enterNote,
  hearingsLeft,
  nextMelodyQuestion,
  noteTotals,
  resetMelodyStats,
  startMelodyCourse,
  stepMelodyBy,
  takeBack,
  type MelodyQuizState,
  type MelodyStats,
  type MelodyTally,
} from "../core/melodyQuiz";
import { fromSavedMelodies, toSavedMelodies } from "../core/melodySaved";
import {
  notePlayback,
  questionPlayback,
  tunePlayback,
} from "../core/melodySchedule";
import { accuracy } from "../core/stats";
import { answerColumns } from "./answerLayout";
import { useScrollRoomForBar } from "./barRoom";
import { ResultSlot } from "./course";
import { ExerciseIcon } from "./ExerciseIcons";
import { MelodyCourse } from "./MelodyCourse";
import { MelodySlots } from "./MelodySlots";
import { PlayIcon } from "./PlayIcon";
import { melodyShortcutFor } from "./shortcuts";
import { MELODIES_KEY, loadSaved, save } from "./storage";
import { useMelodyPlayback } from "./useMelodyPlayback";

function courseNews({ question, progress }: MelodyQuizState) {
  if (melodyCourseComplete(progress) && !question.courseWasComplete) {
    return "Major complete!";
  }
  if (progress.step !== question.step) return `Step ${question.step} complete!`;
  if (question.drill === "practice" && progress.drill === "recall") {
    return "Practice complete! Next up is Recall.";
  }
  return null;
}

export function MelodyQuiz() {
  const [quiz, setQuiz] = useState(
    () => fromSavedMelodies(loadSaved(MELODIES_KEY)) ?? startMelodyCourse(),
  );
  const { question, entered, lastResult, progress, stats, hearings, playback } =
    quiz;
  useEffect(
    () => save(toSavedMelodies({ progress, stats }), MELODIES_KEY),
    [progress, stats],
  );
  const { play, clear, sound, error } = useMelodyPlayback(setQuiz);
  const { degrees, given } = melodyStep(question.step);
  const busy = playback !== "idle";
  const twoRows = lastResult && !lastResult.perfect;
  const left = hearingsLeft(quiz);
  const limited = Number.isFinite(left);
  const disabled = !lastResult && (busy || left === 0);
  const bar = useRef<HTMLDivElement>(null);
  const entry = useRef<HTMLDivElement>(null);
  const result = useRef<HTMLDivElement>(null);
  useScrollRoomForBar(bar);

  // The title and course can scroll away on a short phone. Bring the
  // entire entry area above the bar when starting a question, including
  // when Next replaces a longer comparison.
  const starting = busy && !hearings;
  useLayoutEffect(() => {
    if (starting) entry.current?.scrollIntoView({ block: "nearest" });
  }, [question, starting]);

  // On a short screen the score may be above the visible slots. Show it
  // with the comparisons, without scrolling a tabbed-to tile out of view.
  useLayoutEffect(() => {
    if (
      lastResult &&
      !document.activeElement?.matches(".answer:focus-visible")
    ) {
      result.current?.scrollIntoView({ block: "nearest" });
    }
  }, [lastResult]);

  function step(by: 1 | -1) {
    clear();
    setQuiz(stepMelodyBy(quiz, by));
  }

  function playQuestion() {
    if (!disabled) void play(quiz, questionPlayback(quiz));
  }

  function next() {
    if (!lastResult) return;
    const state = nextMelodyQuestion(quiz);
    void play(state, questionPlayback(state));
  }

  function compare() {
    if (twoRows) void play(quiz, tunePlayback(question, entered), "mine");
  }

  const refocusAfterUndo = useRef(false);
  function undo() {
    refocusAfterUndo.current = !!document.activeElement?.matches(
      '[aria-keyshortcuts="Backspace"]:focus-visible',
    );
    setQuiz(takeBack);
  }
  useLayoutEffect(() => {
    if (!refocusAfterUndo.current) return;
    refocusAfterUndo.current = false;
    // The first button is now the previous note's undo, or the first
    // answer tile if there are no more notes to take back.
    entry.current?.querySelector("button")?.focus();
  }, [entered]);

  function pick(degree: MelodyDegree) {
    if (!degrees.includes(degree)) return;
    if (lastResult) {
      void play(quiz, notePlayback(question, degree, degree), "tiles");
    } else {
      setQuiz((current) => enterNote(current, degree));
    }
  }

  const tabbed = useRef(false);
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === "Tab") tabbed.current = true;
    if (event.defaultPrevented) return;
    const shortcut = melodyShortcutFor(event);
    if (!shortcut) return;
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest("input, select, textarea")) return;
    // Leave activation keys to a control reached with Tab.
    if (
      shortcut.kind === "next" &&
      target?.closest("button, a, summary") &&
      (tabbed.current ||
        target.closest("summary, .confirm, .reset, .step-button"))
    )
      return;
    switch (shortcut.kind) {
      case "degree":
        pick(shortcut.degree);
        break;
      case "back":
        undo();
        break;
      case "play":
        playQuestion();
        break;
      case "compare":
        compare();
        break;
      case "next":
        next();
        break;
    }
    event.preventDefault();
  });
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => onKey(event);
    const pointerdown = () => {
      tabbed.current = false;
    };
    document.addEventListener("keydown", keydown);
    document.addEventListener("pointerdown", pointerdown);
    return () => {
      document.removeEventListener("keydown", keydown);
      document.removeEventListener("pointerdown", pointerdown);
    };
  }, []);

  const key = keyName(question.tonic, "major");
  const latest = entered[entered.length - 1];
  const answered = question.notes.length - (given ? 1 : 0);
  const correct = lastResult?.correct.filter(Boolean).length;
  const replay = limited ? `Replay · ${left} left` : "Replay";
  const sounding = sound?.slot ?? null;
  const playingText =
    sound?.label ??
    (lastResult
      ? "Tap a note to hear it"
      : canEnter(quiz)
        ? `Note ${entered.length + 1} of ${question.notes.length}`
        : question.introduce
          ? "Two examples first"
          : "");

  return (
    <section
      className="quiz-page melody-page"
      aria-labelledby="melodies-heading"
    >
      <h2 id="melodies-heading">
        <ExerciseIcon exercise="melodies" />
        Melodies
      </h2>
      <MelodyCourse progress={progress} busy={busy} onStep={step} />
      <div ref={result}>
        <ResultSlot
          correct={lastResult?.perfect}
          news={lastResult ? [courseNews(quiz)] : []}
          instructions={
            <span>
              Listen to the melody, then tap the notes in order.{" "}
              {given && "The first do is given."}
            </span>
          }
        >
          {lastResult && (
            <>
              {lastResult.perfect && "Correct! "}
              {correct} of {answered} notes correct in {key}.
              <span className="visually-hidden">
                {lastResult.correct.map((right, i) => {
                  const mine = entered[i];
                  const asked = question.notes[i];
                  return right === false && mine && asked
                    ? ` Note ${i + 1}, you chose ${melodyLabel(mine)}. It was ${melodyLabel(asked)}.`
                    : null;
                })}
              </span>
            </>
          )}
        </ResultSlot>
      </div>

      <div className="melody-entry" ref={entry}>
        <MelodySlots
          quiz={quiz}
          sounding={
            sound?.row === "mine" || (!twoRows && sound?.row === "asked")
              ? sounding
              : null
          }
          onUndo={undo}
          onHear={(degree, i) =>
            void play(quiz, notePlayback(question, degree, i), "mine")
          }
        />
        {twoRows && (
          <MelodySlots
            quiz={quiz}
            melody
            sounding={sound?.row === "asked" ? sounding : null}
            onHear={(degree, i) =>
              void play(quiz, notePlayback(question, degree, i))
            }
          />
        )}

        {/* Keep the question's first note clear of live announcements.
            The button shows the new count immediately, speech waits. */}
        <p className="now-playing">
          <span role="status">{playback !== "playing" && playingText}</span>
          {playback === "playing" && playingText}
        </p>
        <p className="visually-hidden" role="status" aria-atomic="true">
          {!lastResult &&
            latest &&
            `Note ${entered.length}, ${melodyLabel(latest)}${given && entered.length === 1 ? ", given" : ""}.`}
        </p>
        <p className="visually-hidden" role="status">
          {!busy &&
            limited &&
            hearings > 0 &&
            `${left} ${left === 1 ? "replay" : "replays"} left.`}
        </p>

        <div
          className="answers tiles"
          role="group"
          aria-label="Answers"
          data-columns={answerColumns(degrees.length)}
        >
          {degrees.map((degree) => (
            <button
              type="button"
              key={degree}
              className={
                sound?.row === "tiles" && sounding === degree
                  ? "answer sounding"
                  : "answer"
              }
              disabled={!lastResult && !canEnter(quiz)}
              aria-label={melodyLabel(degree)}
              aria-keyshortcuts={String(degree)}
              onClick={() => pick(degree)}
            >
              {lastResult && <PlayIcon />}
              <span className="answer-label" data-key={String(degree)}>
                <span className="degree-number">{degree}</span>
                <span className="degree-syllable">
                  {degree === 8 ? "do ↑" : DEGREE_INFO[degree].syllable}
                </span>
              </span>
            </button>
          ))}
        </div>
      </div>
      {error && (
        <p role="alert">
          Couldn't load the piano sounds. Check your connection and try again.
        </p>
      )}
      <div className="action-bar" ref={bar}>
        <div className="controls action-row">
          <button
            type="button"
            className={hearings ? "tonal" : "filled"}
            disabled={disabled}
            onClick={playQuestion}
            data-key="A"
            aria-keyshortcuts="A"
          >
            {hearings ? replay : "Play"}
          </button>
          {twoRows && (
            <button
              type="button"
              className="tonal"
              onClick={compare}
              data-key="C"
              aria-keyshortcuts="C"
            >
              Your answer
            </button>
          )}
          {lastResult && (
            <button
              type="button"
              className="filled"
              onClick={next}
              data-key="Space"
              aria-keyshortcuts="Space Enter"
            >
              Next
            </button>
          )}
        </div>
      </div>
      <Stats stats={stats} onReset={() => setQuiz(resetMelodyStats)} />
    </section>
  );
}

function tallyText({ correct, answered }: MelodyTally) {
  return `${correct} of ${answered} (${accuracy(correct, answered)}%)`;
}

function Stats({
  stats,
  onReset,
}: {
  stats: MelodyStats;
  onReset: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  return (
    <>
      <h3>Your stats</h3>
      <p data-testid="totals">
        Notes right · {tallyText(noteTotals(stats))}
        <br />
        Whole tunes right · {tallyText(stats.tunes)}
      </p>
      {stats.tunes.answered > 0 && !confirming && (
        <button
          type="button"
          className="reset"
          onClick={() => setConfirming(true)}
        >
          Reset stats
        </button>
      )}
      {confirming && (
        <div className="confirm" role="group" aria-label="Reset stats">
          <p>Reset your Melodies stats on this device? This can't be undone.</p>
          <button
            type="button"
            className="filled"
            onClick={() => {
              onReset();
              setConfirming(false);
            }}
          >
            Reset
          </button>
          <button type="button" onClick={() => setConfirming(false)}>
            Cancel
          </button>
        </div>
      )}
      <div className="stats">
        <table>
          <thead>
            <tr>
              <th scope="col">Degree</th>
              <th scope="col">Right</th>
            </tr>
          </thead>
          <tbody>
            {MELODY_DEGREES.map((degree) => {
              const tally = stats.degrees[degree];
              return (
                <tr key={degree}>
                  <th scope="row">{melodyLabel(degree)}</th>
                  <td>{tally ? tallyText(tally) : "–"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
