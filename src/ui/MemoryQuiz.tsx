import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  answerMemory,
  askMemory,
  canAnswerMemory,
  canPlayMemory,
  COMPLETE,
  LENGTHS,
  MEMORY_POINTS,
  oneListen,
  readMemory,
  saveMemory,
  stepMemory,
  type MemoryProgress,
  type MemoryQuestion,
} from "../core/memoryQuiz";
import type { MemoryRow } from "../core/memorySchedule";
import { melodyLabel } from "../core/melodies";
import { RIGHT_POINTS, WRONG_POINTS } from "../core/progress";
import { accuracy } from "../core/stats";
import { Course, CourseBar, ResultSlot } from "./course";
import { ActionBar, ExerciseHeading, QuestionActions } from "./Exercise";
import { progressionShortcutFor } from "./shortcuts";
import { loadSaved, MEMORY_KEY, save } from "./storage";
import { useMemoryPlayback } from "./useMemoryPlayback";

function mode(drill: number) {
  return oneListen(drill) ? "One listen" : "Practice";
}

function MemoryCourse({
  progress,
  busy,
  onStep,
}: {
  progress: MemoryProgress;
  busy: boolean;
  onStep: (by: 1 | -1) => void;
}) {
  const { drill, points, example } = progress;
  const complete = drill === COMPLETE;
  const step = Math.min(Math.floor(drill / 2) + 1, LENGTHS.length);
  return (
    <>
      <details className="settings">
        <summary>How to play</summary>
        <p>
          Listen to both tunes. One note changes pitch. Tap its position,
          counting from the start. Try one example before scoring begins.
        </p>
        <p>
          Replay as often as you like in Practice. In One listen, hear the pair
          once before answering. Afterwards, Compare plays the change with the
          notes next to it. Higher dots mean higher notes.
        </p>
        <p>
          Press A to play, a number to answer, C to compare and Space for the
          next pair.
        </p>
        <p>
          Earn {RIGHT_POINTS} point for a right answer and lose {WRONG_POINTS}{" "}
          for a miss. Reach {MEMORY_POINTS} to move on. Use ‹ and › to revisit
          or skip drills, starting at zero points.
        </p>
      </details>
      <Course progressive>
        <p className="level-line">Major · {LENGTHS[step - 1]} notes</p>
        <div className="step-line">
          <button
            type="button"
            className="step-button"
            aria-label="Step down"
            disabled={busy || drill === 0}
            onClick={() => onStep(-1)}
          >
            ‹
          </button>
          <p role="status">
            {complete
              ? "Major complete"
              : example
                ? "Example · Unscored"
                : `Step ${step} of ${LENGTHS.length} · ${mode(drill)} · ${points}/${MEMORY_POINTS} points`}
          </p>
          <button
            type="button"
            className="step-button"
            aria-label="Step up"
            disabled={busy || example || drill >= COMPLETE - 1}
            onClick={() => onStep(1)}
          >
            ›
          </button>
          <CourseBar
            steps={LENGTHS.length}
            step={step}
            drills={2}
            drill={oneListen(drill) ? 1 : 0}
            fill={points / MEMORY_POINTS}
            complete={complete}
          />
        </div>
      </Course>
    </>
  );
}

const labels = { first: "First tune", second: "Second tune" };

/** Both plots use the same vertical scale and column centres as the slots.
 * No pitch data is rendered until the answer is in. */
function TunePlot({
  question,
  row,
  slot,
}: {
  question: MemoryQuestion;
  row: MemoryRow;
  slot: number | null;
}) {
  const notes = question[row];
  const points = notes.map((d, i) => `${i + 0.5},${9 - d}`).join(" ");
  return (
    <div
      role="img"
      aria-label={`${labels[row]}, ${notes.map(melodyLabel).join(", ")}. Note ${question.changed + 1} changed.`}
    >
      <p className="slots-label">{labels[row]}</p>
      <div className="memory-plot">
        <svg
          viewBox={`0 0 ${notes.length} 9`}
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <polyline
            points={points}
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        {notes.map((degree, i) => (
          <span
            key={i}
            className={i === question.changed ? "changed" : undefined}
          >
            <span
              className={i === slot ? "dot sounding" : "dot"}
              style={{ top: `${((9 - degree) * 100) / 9}%` }}
            />
          </span>
        ))}
      </div>
    </div>
  );
}

export function MemoryQuiz() {
  const [quiz, setQuiz] = useState(() =>
    askMemory(readMemory(loadSaved(MEMORY_KEY))),
  );
  const { question, progress, chosen, busy, heard } = quiz;
  const { play, clear, cue, error } = useMemoryPlayback(setQuiz);
  const [confirming, setConfirming] = useState(false);
  const entry = useRef<HTMLDivElement>(null);
  const focusNext = useRef(false);
  const pointerAction = useRef<Element | null>(null);
  const answered = chosen !== null;
  const canAnswer = canAnswerMemory(quiz);
  const correct = chosen === question.changed;
  const { changed } = question;
  const direction =
    question.second[changed]! > question.first[changed]! ? "higher" : "lower";
  const advanced = question.drill !== progress.drill;

  useEffect(() => save(saveMemory(progress), MEMORY_KEY), [progress]);
  useLayoutEffect(() => {
    if (busy || answered) entry.current?.scrollIntoView({ block: "nearest" });
    if (answered && focusNext.current) {
      focusNext.current = false;
      entry.current
        ?.closest(".memory-page")
        ?.querySelector<HTMLButtonElement>(".next")
        ?.focus();
    }
  }, [busy, answered]);

  function step(by: 1 | -1) {
    clear();
    setQuiz(stepMemory(quiz, by));
  }

  function pick(position: number) {
    // Disabling a keyboard-focused answer would drop focus onto the body.
    focusNext.current = !!entry.current?.querySelector("button:focus-visible");
    setQuiz((state) => answerMemory(state, position));
  }

  function next() {
    if (answered) void play(askMemory(progress));
  }

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === "Tab") pointerAction.current = null;
    const shortcut = progressionShortcutFor(event);
    if (!shortcut || event.defaultPrevented || shortcut.kind === "back") return;
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest("input,textarea,select")) return;
    // A pointer click leaves focus on Replay or Compare. Space still
    // means Next there, but activates a button reached with Tab.
    const control = target?.closest("button,summary,a");
    if (
      shortcut.kind === "next" &&
      control &&
      !(answered && event.code === "Space" && control === pointerAction.current)
    )
      return;
    switch (shortcut.kind) {
      case "answer":
        pick(shortcut.index);
        break;
      case "play":
        void play(quiz);
        break;
      case "compare":
        void play(quiz, true);
        break;
      case "next":
        next();
        break;
    }
    event.preventDefault();
  });
  useLayoutEffect(() => {
    const keydown = (event: KeyboardEvent) => onKey(event);
    const pointerdown = (event: PointerEvent) => {
      pointerAction.current =
        event.target instanceof Element
          ? event.target.closest(".memory-page .action-bar button")
          : null;
    };
    document.addEventListener("keydown", keydown);
    document.addEventListener("pointerdown", pointerdown);
    return () => {
      document.removeEventListener("keydown", keydown);
      document.removeEventListener("pointerdown", pointerdown);
    };
  }, []);

  const announcement =
    question.example && answered
      ? "Example complete. Practice next."
      : !advanced
        ? null
        : progress.drill === COMPLETE
          ? "Major complete!"
          : oneListen(progress.drill)
            ? "Practice complete! One listen next."
            : `Step complete! ${LENGTHS[progress.drill / 2]} notes next.`;
  return (
    <section className="quiz-page memory-page" aria-labelledby="memory-heading">
      <ExerciseHeading
        exercise="memory"
        mode={question.example ? "Example" : mode(question.drill)}
      >
        Musical memory
      </ExerciseHeading>
      <MemoryCourse progress={progress} busy={busy} onStep={step} />
      <div className="memory-entry" ref={entry}>
        <ResultSlot
          correct={answered ? correct : undefined}
          news={[announcement]}
          instructions={
            <>
              <strong>Which note changed?</strong>
              {!heard && (
                <>
                  <br />
                  {question.example
                    ? "Listen to both tunes, then tap a number."
                    : oneListen(question.drill)
                      ? "Hear the pair once."
                      : "Replay as often as you like."}
                </>
              )}
            </>
          }
        >
          {correct ? "Correct!" : `You chose ${chosen! + 1}.`} Note{" "}
          {changed + 1} was {direction} the second time.
        </ResultSlot>
        <p className="now-playing">
          <span role="status">{canAnswer && "Choose a position"}</span>
          {cue ? labels[cue.row] : busy && "Loading piano…"}
        </p>
        <div className="memory-positions" role="group" aria-label="Answers">
          {question.first.map((_, i) => {
            const right = answered && changed === i;
            const picked = chosen === i;
            const mark = right ? "✓" : picked ? "✗" : "";
            const label = `Note ${i + 1}${picked ? ", your choice" : ""}${right ? ", correct" : picked ? ", incorrect" : ""}`;
            return (
              <button
                key={i}
                type="button"
                className={[
                  "slot",
                  right ? "right" : picked ? "picked" : "",
                  cue?.slot === i ? "sounding" : "",
                ].join(" ")}
                aria-label={label}
                aria-keyshortcuts={String(i + 1)}
                disabled={!canAnswer}
                onClick={() => pick(i)}
              >
                {i + 1}
                {mark && (
                  <span className="mark" aria-hidden="true">
                    {mark}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        {answered &&
          (["first", "second"] as const).map((row) => (
            <TunePlot
              key={row}
              question={question}
              row={row}
              slot={cue?.row === row ? cue.slot : null}
            />
          ))}
        {error && <p role="alert">{error}</p>}
      </div>
      <ActionBar>
        <QuestionActions
          heard={heard}
          disabled={!canPlayMemory(quiz)}
          onPlay={() => void play(quiz)}
          onCompare={answered ? () => void play(quiz, true) : undefined}
          onNext={answered ? next : undefined}
        />
      </ActionBar>
      <h3>Your stats</h3>
      <p data-testid="totals">
        {progress.correct} of {progress.answered} right (
        {accuracy(progress.correct, progress.answered)}%)
      </p>
      {progress.answered > 0 && !confirming && (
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
          <p>
            Reset your Musical memory stats on this device? This can't be
            undone.
          </p>
          <button
            type="button"
            className="filled"
            onClick={() => {
              setQuiz((state) => ({
                ...state,
                progress: { ...state.progress, answered: 0, correct: 0 },
              }));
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
    </section>
  );
}
