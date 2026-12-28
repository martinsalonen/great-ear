import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { keyName } from "../core/degrees";
import {
  MELODY_DEGREES,
  MELODY_STEPS,
  melodyLabel,
  melodyStep,
  type MelodyDegree,
} from "../core/melodies";
import { melodyCourseComplete, MELODY_POINTS } from "../core/melodyProgress";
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
import { keyEvent } from "../core/keys";
import { QUARTER } from "../core/degreeSchedule";

import { PracticeTools } from "./IntervalGuide";
import { IntervalDialog, type Panel } from "./IntervalDialog";
import { NoteLabelOptions } from "./IntervalSettings";
import { readLabelMode } from "./intervalLabels";
import { MelodyPiano } from "./MelodyPiano";
import "./Melodies.css";

import { stepText } from "./melodyText";
import { MelodyCourse } from "./MelodyCourse";
import { MelodySlots } from "./MelodySlots";
import { PlayIcon } from "./PlayIcon";
import { melodyShortcutFor } from "./shortcuts";
import {
  MELODIES_KEY,
  loadSaved,
  save,
  loadPreference,
  savePreference,
} from "./storage";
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

  const [panel, setPanel] = useState<Panel | null>(null);
  const [mode, setMode] = useState(() =>
    readLabelMode(loadPreference("note-labels")),
  );
  const [draft, setDraft] = useState(mode);
  const [focus, setFocus] = useState<number | null>(null);
  const entry = useRef<HTMLDivElement>(null);
  const selected =
    (sound?.row === "piano" ? null : sound?.slot) ??
    focus ??
    lastResult?.correct.indexOf(false) ??
    -1;
  const undoable = canEnter(quiz) && entered.length > Number(!!given);
  const undoButton = useRef<HTMLButtonElement>(null);
  const mainButton = useRef<HTMLButtonElement>(null);
  const refocusFromUndo = useRef(false);
  useLayoutEffect(() => {
    if (!refocusFromUndo.current) return;
    refocusFromUndo.current = false;
    if (lastResult) mainButton.current?.focus();
    else if (!undoable)
      entry.current
        ?.querySelector<SVGGElement>('.keyboard [data-degree="1"]')
        ?.focus();
  }, [entered, lastResult, undoable]);
  function undo() {
    if (!undoable) return;
    refocusFromUndo.current = !!undoButton.current?.matches(":focus-visible");
    setQuiz(takeBack);
  }
  function step(by: 1 | -1) {
    if (busy) return;
    clear();
    setFocus(null);
    setQuiz(stepMelodyBy(quiz, by));
  }
  function playQuestion() {
    if (!disabled) void play(quiz, questionPlayback(quiz));
  }
  function next() {
    if (!lastResult) return;
    setFocus(null);
    const state = nextMelodyQuestion(quiz);
    void play(state, questionPlayback(state));
  }
  function compare() {
    if (twoRows) void play(quiz, tunePlayback(question, entered), "mine");
  }
  function pick(degree: MelodyDegree) {
    if (lastResult) {
      void play(quiz, notePlayback(question, degree, degree), "piano");
    } else if (canEnter(quiz) && degrees.includes(degree)) {
      // A number shortcut can finish the answer while Undo still has focus.
      refocusFromUndo.current = document.activeElement === undoButton.current;
      setQuiz((current) => enterNote(current, degree));
    }
  }
  function hear(degree: MelodyDegree, index: number, row: "mine" | "asked") {
    setFocus(index);
    void play(quiz, notePlayback(question, degree, index), row);
  }
  function playPitch(note: string) {
    const event = keyEvent(note, 2 * QUARTER);
    void play(
      quiz,
      {
        events: [event],
        cues: [{ start: 0, slot: null, label: null }],
        hearingAt: null,
        end: event.duration,
      },
      "piano",
    );
  }
  const tabbed = useRef(false);
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (["Tab", "ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key))
      tabbed.current = true;
    if (panel || event.defaultPrevented) return;
    const shortcut = melodyShortcutFor(event);
    if (!shortcut) return;
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest("input, select, textarea")) return;
    // Leave activation keys to a control reached with Tab.
    if (
      shortcut.kind === "next" &&
      target?.closest("button, a, summary, [role=button]") &&
      (tabbed.current || target.closest(".practice-gear, .tune-top"))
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
        if (lastResult) next();
        else playQuestion();
        break;
    }
    event.preventDefault();
  });
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => onKey(event);
    const pointerdown = () => {
      tabbed.current = false;
    };
    // Route a pointer user's Space to Replay/Next before the focused SVG
    // key can repeat their last note. Tab and arrow users activate the key.
    document.addEventListener("keydown", keydown, true);
    document.addEventListener("pointerdown", pointerdown);
    return () => {
      document.removeEventListener("keydown", keydown, true);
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

  const score = correct + " of " + answered;
  const perfect = lastResult?.perfect;
  const news = lastResult && courseNews(quiz);
  const octave = selected;
  const isOctave = (i: number) =>
    Math.abs((entered[i] ?? 0) - (question.notes[i] ?? 0)) === 7;
  const octaveMessage =
    lastResult && isOctave(octave)
      ? "Note " +
        (octave + 1) +
        " was an octave too " +
        (entered[octave] === 1 ? "low" : "high") +
        "."
      : null;
  const heading = lastResult
    ? perfect
      ? "Perfect!"
      : score + " correct"
    : busy
      ? "Listen"
      : canEnter(quiz)
        ? "Enter the notes"
        : "Listen first";
  const detail = lastResult
    ? news ||
      (perfect
        ? "Replay the melody or try any key."
        : octaveMessage || "Tap a note to hear the difference.")
    : busy
      ? playingText
      : canEnter(quiz)
        ? "Tap in order. Your taps are silent."
        : given
          ? "The first note is given. Fill in the rest."
          : "Listen, then enter " +
            question.notes.length +
            " notes from memory.";
  const mainLabel = lastResult ? "Next melody" : hearings ? replay : "Play";
  return (
    <section className="melody-study" aria-labelledby="melodies-heading">
      <PracticeTools
        open={(nextPanel) => {
          setDraft(mode);
          setPanel(nextPanel);
        }}
      />
      <div className="tune-stage">
        <div className="tune-top">
          <div className="tune-key">
            {question.drill === "practice" ? "Practice" : "Recall"} · {key}
          </div>
          <div className="tune-title">
            <h2 id="melodies-heading">Melodies</h2>
            <button
              type="button"
              aria-haspopup="dialog"
              aria-label={"Your course, " + stepText(progress)}
              onClick={() => setPanel("course")}
            >
              Step {progress.step} of {MELODY_STEPS.length} ›
            </button>
          </div>
          <button
            type="button"
            className="tune-progress"
            aria-haspopup="dialog"
            onClick={() => setPanel("course")}
          >
            <span aria-hidden="true">
              <i
                style={{ width: (100 * progress.points) / MELODY_POINTS + "%" }}
              />
            </span>
            {melodyCourseComplete(progress)
              ? "Major complete"
              : progress.points + " / " + MELODY_POINTS + " points"}{" "}
            <svg
              aria-hidden="true"
              width="18"
              height="18"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="m5 8 5 5 5-5" />
            </svg>
          </button>
          <span className="visually-hidden" role="status">
            {stepText(progress)}
          </span>
        </div>
        <div className="tune-study" ref={entry}>
          <div className="tune-prompt">
            <h3
              className={
                perfect ? "perfect" : twoRows ? "tune-miss" : undefined
              }
            >
              {perfect && <span aria-hidden="true">✓</span>}
              {heading}
            </h3>
            {error ? (
              <p role="alert">
                Couldn't load the piano sounds. Check your connection and try
                again.
              </p>
            ) : (
              <p>{detail}</p>
            )}
            <span className="visually-hidden" role="status">
              {lastResult && (
                <>
                  {score} notes correct in {key}. {news}
                  {lastResult.correct.map((right, i) => {
                    const mine = entered[i],
                      asked = question.notes[i];
                    return right === false && mine && asked
                      ? " Note " +
                          (i + 1) +
                          ", you chose " +
                          melodyLabel(mine) +
                          ". It was " +
                          melodyLabel(asked) +
                          (isOctave(i)
                            ? mine === 1
                              ? ", an octave too low."
                              : ", an octave too high."
                            : ".")
                      : null;
                  })}
                </>
              )}
            </span>
          </div>
          <div className="tune-rows printed-keys">
            <MelodySlots
              quiz={quiz}
              mode={mode}
              selected={selected}
              sounding={
                sound?.row === "mine" || (!twoRows && sound?.row === "asked")
                  ? sounding
                  : null
              }
              onPlay={twoRows ? compare : playQuestion}
              onHear={(d, i) => hear(d, i, "mine")}
            />
            {twoRows ? (
              <MelodySlots
                quiz={quiz}
                melody
                mode={mode}
                selected={selected}
                sounding={sound?.row === "asked" ? sounding : null}
                onPlay={playQuestion}
                onHear={(d, i) => hear(d, i, "asked")}
              />
            ) : (
              <div className="tune-under">
                <span>
                  {perfect
                    ? "All notes matched"
                    : !hearings && !busy && question.introduce
                      ? "2 examples first"
                      : ""}
                </span>
                {!lastResult && (
                  <button
                    type="button"
                    ref={undoButton}
                    aria-keyshortcuts="Backspace"
                    aria-disabled={!undoable}
                    onClick={undo}
                  >
                    <svg
                      aria-hidden="true"
                      width="18"
                      height="18"
                      viewBox="0 0 20 20"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M7 3 3 7l4 4M3 7h9a5 5 0 0 1 0 10H7" />
                    </svg>
                    Undo
                  </button>
                )}
              </div>
            )}
          </div>
          <MelodyPiano
            quiz={quiz}
            mode={mode}
            sounding={sound?.midi ?? null}
            selected={selected}
            onPick={pick}
            onPitch={playPitch}
          />
          <div className="visually-hidden">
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
          </div>
        </div>
        <div className="tune-actions">
          <button
            ref={mainButton}
            className="filled"
            type="button"
            aria-disabled={disabled}
            aria-keyshortcuts={lastResult ? "Space" : "A Space"}
            onClick={lastResult ? next : playQuestion}
          >
            {lastResult ? <span aria-hidden="true">→</span> : <PlayIcon />}
            {mainLabel}
          </button>
        </div>
      </div>
      {panel && (
        <IntervalDialog
          exercise="Melodies"
          panel={panel}
          onClose={() => setPanel(null)}
        >
          <div className="scroll">
            {panel === "settings" && (
              <NoteLabelOptions mode={draft} onChange={setDraft} />
            )}
            {panel === "course" && (
              <MelodyCourse progress={progress} busy={busy} onStep={step} />
            )}
            {panel === "stats" && (
              <Stats stats={stats} onReset={() => setQuiz(resetMelodyStats)} />
            )}
          </div>
          <div className="bottom">
            <button
              type="button"
              className="primary"
              onClick={() => {
                if (panel === "settings") {
                  setMode(draft);
                  savePreference("note-labels", draft);
                }
                setPanel(null);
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
