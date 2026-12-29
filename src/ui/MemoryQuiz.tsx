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
} from "../core/memoryQuiz";

import { RIGHT_POINTS, WRONG_POINTS } from "../core/progress";
import { accuracy } from "../core/stats";
import { Course, CourseBar } from "./course";
import { PracticeTools } from "./IntervalGuide";
import { IntervalDialog, type Panel } from "./IntervalDialog";
import { NoteLabelOptions } from "./IntervalSettings";
import { readLabelMode } from "./intervalLabels";
import { MemoryDial } from "./MemoryDial";
import { MemoryStaff } from "./MemoryStaff";
import { PlayIcon } from "./PlayIcon";
import "./Memory.css";
import { progressionShortcutFor, preventRepeatedActivation } from "./shortcuts";
import {
  loadPreference,
  savePreference,
  loadSaved,
  MEMORY_KEY,
  save,
} from "./storage";
import { useMemoryPlayback } from "./useMemoryPlayback";

function mode(drill: number) {
  return oneListen(drill) ? "One listen" : "Practice";
}

function stepText({ drill, points, example }: MemoryProgress) {
  if (example) return "Example · Unscored";
  if (drill === COMPLETE) return "Major complete";
  return `Step ${Math.floor(drill / 2) + 1} of ${LENGTHS.length} · ${mode(drill)} · ${points}/${MEMORY_POINTS} points`;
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
          notes next to it. Tap a note on the dial to hear it. The two colours
          show the first and second pitches at the same position on the staff.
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
          <p role="status">{stepText(progress)}</p>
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

export function MemoryQuiz() {
  const [quiz, setQuiz] = useState(() =>
    askMemory(readMemory(loadSaved(MEMORY_KEY))),
  );
  const { question, progress, chosen, busy, heard } = quiz;
  const { play, clear, cue, error } = useMemoryPlayback(setQuiz);
  const [confirming, setConfirming] = useState(false);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [label, setLabel] = useState(() =>
    readLabelMode(loadPreference("note-labels")),
  );
  const [draft, setDraft] = useState(label);
  function closePanel() {
    setPanel(null);
    setConfirming(false);
  }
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
    if ((busy || answered) && !panel)
      entry.current?.scrollIntoView({ block: "nearest" });
    if (answered && focusNext.current) {
      focusNext.current = false;
      entry.current
        ?.closest(".memory-page")
        ?.querySelector<HTMLButtonElement>(".next")
        ?.focus();
    }
  }, [busy, answered, panel]);

  function changeStep(by: 1 | -1) {
    clear();
    setQuiz(stepMemory(quiz, by));
  }

  function pick(position: number) {
    // Disabling a keyboard-focused answer would drop focus onto the body.
    focusNext.current = !!entry.current?.querySelector(
      ".memory-slot:focus-visible",
    );
    setQuiz((state) => answerMemory(state, position));
  }

  function next() {
    if (answered) void play(askMemory(progress));
  }

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (panel) return;
    if (event.key === "Tab") pointerAction.current = null;
    const target = event.target instanceof Element ? event.target : null;
    if (event.defaultPrevented || target?.closest("input,textarea,select"))
      return;
    if (preventRepeatedActivation(event)) return;
    const shortcut = progressionShortcutFor(event);
    if (!shortcut || shortcut.kind === "back") return;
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
        void play(quiz, "compare");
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
          ? event.target.closest(".memory-entry button")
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

  const step = Math.min(Math.floor(progress.drill / 2) + 1, LENGTHS.length);
  const one = oneListen(question.drill);
  const heading = answered
    ? (correct ? "Correct" : "Not quite") +
      " · Note " +
      (changed + 1) +
      (direction === "higher" ? " went up" : " went down")
    : "Which note changed?";
  const detail = answered
    ? (correct ? "" : "You chose Note " + (chosen + 1) + ". ") +
      (question.example || !announcement
        ? "Tap a pitch to hear it."
        : announcement)
    : !heard
      ? "Listen to both tunes, then tap a number."
      : "Tap its position in the tune.";
  const sharedPitch = cue?.single && cue.slot !== changed;
  const action = answered
    ? question.example
      ? "Start practice"
      : "Next pair"
    : heard
      ? "Replay"
      : "Play";
  return (
    <section className="memory-page" aria-labelledby="memory-heading">
      <PracticeTools
        open={(nextPanel) => {
          setDraft(label);
          setPanel(nextPanel);
        }}
      />
      <div className="memory-stage">
        <div className="tune-top">
          <div className="tune-key">
            {question.example ? "Example" : mode(question.drill)} ·{" "}
            {question.first.length} notes
          </div>
          <div className="tune-title">
            <h2 id="memory-heading">Musical memory</h2>
            <button
              type="button"
              aria-label={
                "Your course, Step " +
                step +
                " of " +
                LENGTHS.length +
                ", " +
                (progress.example ? "Example" : mode(progress.drill))
              }
              aria-haspopup="dialog"
              onClick={() => setPanel("course")}
            >
              Step {step} of {LENGTHS.length}
              {!question.example && " ›"}
            </button>
          </div>
          <button
            className="tune-progress"
            type="button"
            aria-haspopup="dialog"
            onClick={() => setPanel("course")}
          >
            <span aria-hidden="true">
              <i
                style={{
                  width:
                    progress.drill === COMPLETE
                      ? "100%"
                      : (100 * progress.points) / MEMORY_POINTS + "%",
                }}
              />
            </span>
            {question.example
              ? "Unscored"
              : progress.drill === COMPLETE
                ? "Major complete"
                : progress.points + " / " + MEMORY_POINTS + " points"}{" "}
            {!question.example && <span aria-hidden="true">⌄</span>}
          </button>
          <span role="status" className="visually-hidden">
            {stepText(progress)}
          </span>
        </div>
        <div
          className="memory-entry"
          ref={entry}
          data-start={!heard && !busy && !answered}
        >
          <div className="tune-prompt">
            <h3 className={correct ? "perfect" : undefined}>{heading}</h3>
            {error ? <p role="alert">{error}</p> : <p>{detail}</p>}
            <span className="visually-hidden" role="status">
              {answered && (
                <>
                  {correct ? "Correct!" : "You chose " + (chosen + 1) + "."}{" "}
                  Note {changed + 1} was {direction} the second time.{" "}
                  {announcement}
                </>
              )}
            </span>
          </div>
          <div className="memory-orbit">
            <MemoryDial
              quiz={quiz}
              mode={label}
              cue={cue}
              pick={pick}
              hear={(slot, row) => void play(quiz, { slot, row })}
              compare={() => void play(quiz, "compare")}
            />
          </div>
          <div
            className="memory-feedback"
            data-row={sharedPitch ? "both" : cue?.row}
          >
            {answered && <MemoryStaff question={question} cue={cue} />}
            <p className="now-playing">
              <span role="status" className="visually-hidden">
                {canAnswer && "Choose a position"}
              </span>
              {cue
                ? sharedPitch
                  ? "Both tunes"
                  : cue.row === "first"
                    ? "First tune"
                    : "Second tune"
                : busy
                  ? "Loading piano…"
                  : null}
            </p>
            {!busy && !answered && (
              <p>
                {one
                  ? heard
                    ? "One listen · Choose a position"
                    : "Hear the pair once."
                  : "Replay as often as you like."}
              </p>
            )}
          </div>
          <div className="memory-actions">
            {answered && (
              <button
                type="button"
                className="memory-replay"
                aria-keyshortcuts="A"
                onClick={() => void play(quiz)}
              >
                <span aria-hidden="true">↻</span>Replay
              </button>
            )}
            <button
              type="button"
              className={answered ? "filled next" : "filled"}
              aria-keyshortcuts={answered ? "Space" : "A"}
              aria-disabled={!answered && !canPlayMemory(quiz)}
              onClick={answered ? next : () => void play(quiz)}
            >
              {answered ? <span aria-hidden="true">→</span> : <PlayIcon />}
              {action}
            </button>
          </div>
        </div>
      </div>
      {panel && (
        <IntervalDialog
          exercise="Musical memory"
          panel={panel}
          onClose={closePanel}
        >
          <div className="scroll">
            {panel === "settings" && (
              <NoteLabelOptions mode={draft} onChange={setDraft} />
            )}
            {panel === "course" && (
              <MemoryCourse
                progress={progress}
                busy={busy}
                onStep={changeStep}
              />
            )}
            {panel === "stats" && (
              <>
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
                  <div
                    className="confirm"
                    role="group"
                    aria-label="Reset stats"
                  >
                    <p>
                      Reset your Musical memory stats on this device? This can't
                      be undone.
                    </p>
                    <button
                      type="button"
                      className="filled"
                      onClick={() => {
                        setQuiz((state) => ({
                          ...state,
                          progress: {
                            ...state.progress,
                            answered: 0,
                            correct: 0,
                          },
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
              </>
            )}
          </div>
          <div className="bottom">
            <button
              type="button"
              className="primary"
              onClick={() => {
                if (panel === "settings") {
                  setLabel(draft);
                  savePreference("note-labels", draft);
                }
                closePanel();
              }}
            >
              {panel === "settings" ? "Apply changes" : "Done"}
            </button>
          </div>
        </IntervalDialog>
      )}
    </section>
  );
}
