import { useEffect, useEffectEvent, useRef, useState } from "react";
import {
  type DegreeQuizState,
  answerDegree,
  currentLevel,
  currentStep,
  fromSavedDegrees,
  nextDegreeQuestion,
  startDegreeCourse,
  toSavedDegrees,
} from "../core/degreeQuiz";
import {
  finalDegreeStep,
  newestAt,
  newestStillNeeded,
  degreeLevelNumber,
} from "../core/degreeProgress";
import {
  comparisonPlayback,
  hearPlayback,
  introPlayback,
  NOTE_DURATION,
  questionEvents,
  rightAnswerPlayback,
} from "../core/degreeSchedule";
import {
  displayNote,
  resolution,
  scaleLabel,
  keyName,
  keyScale,
  semitones,
  type Degree,
} from "../core/degrees";
import { keyEvent, spellKey } from "../core/keys";
import { degreeAt, pianoTonic } from "../core/degreePiano";
import { ExerciseIcon } from "./ExerciseIcons";
import { TO_MOVE_UP } from "../core/progress";
import { Keyboard } from "./Keyboard";
import { DegreeTiles } from "./DegreeTiles";
import { degreeText, describeDegree } from "./degreeText";
import { askedDegree, degreeShortcutFor } from "./shortcuts";
import {
  DEGREES_KEY,
  loadPreference,
  loadSaved,
  save,
  savePreference,
} from "./storage";
import { PracticeTools, ListeningWave } from "./IntervalGuide";
import { readLabelMode } from "./intervalLabels";
import type { Panel } from "./IntervalDialog";
import { useDegreePlayback } from "./useDegreePlayback";
import { DegreePanels } from "./DegreePanels";
import "./Degrees.css";

export function DegreeQuiz() {
  const [quiz, setQuiz] = useState(
    () => fromSavedDegrees(loadSaved(DEGREES_KEY)) ?? startDegreeCourse(),
  );
  const [mode, setMode] = useState(() =>
    readLabelMode(loadPreference("note-labels")),
  );
  const [panel, setPanel] = useState<Panel | null>(null);
  const [selection, setSelection] = useState<{
    degrees: readonly Degree[];
    upper: boolean;
  } | null>(null);
  const [intro, setIntro] = useState<Degree | null>(null);
  const [score, setScore] = useState({ right: 0, total: 0 });
  const [played, setPlayed] = useState(false);
  const tabbed = useRef(false);
  const introTap = useRef<{ time: number; x: number; y: number } | null>(null);
  const lastAnswer = useRef(-Infinity);
  const { sound, heard, loading, cue, play, error, stop } = useDegreePlayback();
  const { question, settings, lastResult } = quiz;
  const { tonic, place } = question;
  const level = currentLevel(quiz),
    step = currentStep(quiz);
  useEffect(() => {
    save(toSavedDegrees(quiz), DEGREES_KEY);
    if (level) savePreference("degrees-last-course", level);
  }, [quiz, level]);

  const graded = lastResult !== null;
  const correct = lastResult?.correct;
  const asked = place.degree;
  const degrees = selection?.degrees ?? settings.degrees;
  const asking =
    sound === "question" || sound === "review" || (sound === "note" && !graded);
  const locked = asking || sound === "intro";
  const answering = heard && !graded && !locked;
  const low = pianoTonic(question, graded, intro ?? undefined);
  const scale = keyScale(tonic, settings.scale);
  const note = (midi: number) => spellKey(midi, scale);
  const label = (d: Degree) => describeDegree(d, mode);
  const home = mode === "numbers" ? "1" : "Do";
  const comparing = sound === "comparison";
  function ask(state: DegreeQuizState, replay: boolean) {
    setIntro(null);
    setPlayed(true);
    const events = questionEvents(state.question, replay || state.withCadence);
    const target = events[events.length - 1]!;
    play(state.lastResult ? "review" : "question", {
      events,
      shown: state.lastResult
        ? [{ midi: target.midi, start: target.time }]
        : [],
    });
  }
  function playNote() {
    if (!heard || locked) return;
    const events = questionEvents(question, false);
    play("note", {
      events,
      shown: graded ? [{ midi: events[0]!.midi, start: 0 }] : [],
    });
  }
  function single(midi: number) {
    play("single", {
      events: [keyEvent(note(midi), NOTE_DURATION)],
      shown: [{ midi, start: 0 }],
    });
  }
  function path(d: Degree) {
    play("path", hearPlayback(question, d), () => d);
  }
  function compare(d: Degree) {
    const plan = comparisonPlayback(question, d);
    play("comparison", plan, (i) => (i < plan.chosenSteps ? d : asked));
  }
  function answer(d: Degree, upper = false, time = 0) {
    if (!answering) return;
    lastAnswer.current = time;
    setSelection({ degrees, upper });
    setQuiz(answerDegree(quiz, d));
    setScore((s) => ({
      right: s.right + Number(d === asked),
      total: s.total + 1,
    }));
    if (d === asked)
      play(
        "reply",
        rightAnswerPlayback(tonic, place, settings.resolution, settings.scale),
        () => d,
      );
    else compare(d);
  }
  function tap(midi: number, time: number) {
    if (locked) return;
    const offset = midi - low;
    if (answering) {
      const d = degreeAt(offset, degrees);
      if (d !== undefined) answer(d, offset === 12, time);
    } else if (!graded || time - lastAnswer.current > 350) single(midi);
  }
  function change(state: DegreeQuizState) {
    if (question !== state.question) {
      stop(true);
      setIntro(null);
      setSelection(null);
      setPlayed(false);
    } else if (state.progressive !== quiz.progressive) {
      stop();
      setIntro(null);
    }
    setQuiz(state);
  }
  function next(event?: React.MouseEvent<HTMLButtonElement>) {
    introTap.current = event?.detail
      ? { time: event.timeStamp, x: event.clientX, y: event.clientY }
      : null;
    const state = nextDegreeQuestion(quiz);
    change(state);
    const added = state.introduced;
    if (added !== null && currentLevel(state)) {
      setIntro(added);
      play("intro", introPlayback(state.question, added), () => added);
    } else ask(state, false);
  }
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === "Tab") tabbed.current = true;
    if (panel || event.defaultPrevented) return;
    if (event.repeat && (event.key === "Enter" || event.code === "Space")) {
      event.preventDefault();
      return;
    }
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest("input,textarea,select")) return;
    const key = degreeShortcutFor(event);
    if (!key) return;
    if (
      key.kind === "next" &&
      ((tabbed.current && target?.closest("button,a")) || target?.closest("a"))
    )
      return;
    event.preventDefault();
    if (
      locked &&
      !(graded && key.kind === "next") &&
      !(sound === "intro" && (key.kind === "play" || key.kind === "next"))
    )
      return;
    switch (key.kind) {
      case "degree": {
        const d = askedDegree(key.degree, degrees);
        if (d !== null) {
          if (graded) path(d);
          else answer(d);
        }
        break;
      }
      case "play":
        ask(quiz, played);
        break;
      case "note":
        playNote();
        break;
      case "next":
        if (graded) next();
        else ask(quiz, played);
        break;
      case "compare":
        if (lastResult && !correct) compare(lastResult.chosen);
        break;
    }
  });
  useEffect(() => {
    const listen = (e: KeyboardEvent) => onKey(e);
    const pointer = () => {
      tabbed.current = false;
    };
    document.addEventListener("pointerdown", pointer);
    document.addEventListener("keydown", listen);
    return () => {
      document.removeEventListener("keydown", listen);
      document.removeEventListener("pointerdown", pointer);
    };
  }, []);
  const title = graded
    ? (correct ? "Correct! " : "It was ") + label(asked)
    : intro
      ? "New: " + label(intro)
      : asking
        ? "Listen for the note"
        : heard
          ? "Which note did you hear?"
          : "Find the note";
  const detail = lastResult
    ? correct
      ? "Tap a degree to hear its resolution."
      : "You chose " + label(lastResult.chosen) + ". Compare both notes."
    : intro
      ? "Hear its path home before the question."
      : asking
        ? "Remember the final note."
        : heard
          ? "Tap your answer on the piano."
          : "Play the question, then tap a key.";
  const bar = cue
    ? displayNote(note(cue.midi))
    : locked
      ? "Listening"
      : graded
        ? "Single notes"
        : answering
          ? "Choose a key"
          : "Tap a key to play";
  const newest = level && step ? newestAt(level, step.step) : null;
  const left =
    level && step && step.points === TO_MOVE_UP
      ? newestStillNeeded(step, level)
      : 0;
  const course =
    level && step
      ? step.step >= finalDegreeStep(level)
        ? "Complete"
        : newest && left > 0
          ? label(newest) + " · " + left + " to go"
          : "Step " + step.step + " · " + step.points + "/" + TO_MOVE_UP
      : "Free practice";
  const stopping = comparing || sound === "reply" || sound === "path";
  const comparisonLabel = stopping ? "Stop" : correct ? "Resolve" : "Compare";
  const status = lastResult
    ? (correct ? "Correct: " : "Not quite: it was ") +
      label(asked) +
      " (" +
      displayNote(question.note) +
      " in " +
      keyName(tonic, settings.scale) +
      "). " +
      (!correct ? "You chose " + label(lastResult.chosen) + ". " : "") +
      (asked === 1
        ? "Already home."
        : "Path to " +
          home +
          ": " +
          resolution(place, settings.scale)
            .map((p) => label(p.degree))
            .join(" → ") +
          ".")
    : "";
  const news =
    quiz.reached === "complete" && level
      ? scaleLabel(level) +
        " complete!" +
        (quiz.courseNext ? " Next: " + scaleLabel(quiz.courseNext) + "." : "")
      : typeof quiz.reached === "number"
        ? [
            "",
            "New: low octave, a new key every question",
            "New: high octave, a new key every question",
            "New: keys and octaves change every question",
          ][quiz.reached]
        : graded && quiz.introduced
          ? "Next up: " + label(quiz.introduced)
          : null;
  const entered =
    quiz.enteredLevel &&
    "Level " +
      degreeLevelNumber(quiz.enteredLevel).number +
      " · " +
      scaleLabel(quiz.enteredLevel);
  const update = graded ? news : entered;
  const hint =
    typeof quiz.reached === "number" && graded
      ? [
          "",
          "Low octave · New key each time",
          "High octave · New key each time",
          "New key and octave each time",
        ][quiz.reached]
      : update;

  return (
    <section className="degree-page" aria-labelledby="degrees-heading">
      <PracticeTools open={setPanel} />
      <div className="degree-stage" data-many={degrees.length > 7}>
        <div className="degree-top">
          <div className="degree-meta">
            <span>{keyName(tonic, settings.scale)}</span>
            <button
              type="button"
              onClick={() => setPanel("course")}
              aria-haspopup="dialog"
              aria-label={"Your course, " + course}
            >
              {course} ›
            </button>
          </div>
          <div className="degree-name">
            <h2 id="degrees-heading">
              <ExerciseIcon exercise="degrees" />
              Scale degrees
            </h2>
            <button
              type="button"
              aria-disabled={locked}
              onClick={() => {
                if (!locked) single(low);
              }}
            >
              <span aria-hidden="true">♫ </span>Hear {home}
            </button>
          </div>
        </div>
        <div className="degree-wave">
          <ListeningWave active={asking} />
        </div>
        <div
          className="degree-message"
          data-result={lastResult ? (correct ? "correct" : "wrong") : undefined}
        >
          <h3
            className={
              graded ? (correct ? "degree-right" : "degree-wrong") : undefined
            }
          >
            {title}
          </h3>
          {error ? <p role="alert">{error}</p> : <p>{hint || detail}</p>}
          <p className="visually-hidden" role="status">
            {status || (intro ? title : "")}
            {update && <span className="announcement"> {update}</span>}
          </p>
        </div>
        <div className="degree-board">
          <div className="piano-rail">{bar}</div>
          <div className="degree-keys">
            <Keyboard
              low={low}
              lit={
                cue && sound === "single"
                  ? [
                      {
                        midi: cue.midi,
                        label: displayNote(note(cue.midi)).replace(/\d+$/, ""),
                      },
                    ]
                  : []
              }
              marked={[]}
              playable={{
                pressed: cue?.midi ?? null,
                play: (midi) => tap(midi, performance.now()),
                name: (midi) => displayNote(note(midi)),
                disabled: (midi) =>
                  locked || (answering && !degreeAt(midi - low, degrees)),
              }}
              guide={(midi) => {
                const offset = midi - low;
                const d = degreeAt(offset, degrees);
                if (d === undefined) return undefined;
                const chosen =
                  lastResult?.chosen === d &&
                  offset === (selection?.upper ? 12 : semitones(d));
                const target =
                  graded &&
                  asked === d &&
                  offset === (correct && selection?.upper ? 12 : semitones(d));
                return {
                  ...degreeText(d, mode),
                  degree: String(d),
                  sounding: cue?.midi === midi,
                  role: target ? "target" : chosen ? "mistake" : undefined,
                };
              }}
            />
          </div>
        </div>
        <div className="degree-feedback">
          {lastResult ? (
            <>
              <div className="degree-resolve" data-stopping={stopping}>
                <div>
                  <h3>Resolve to {home}</h3>
                  <p>Play single notes on the piano.</p>
                </div>
                <button
                  type="button"
                  aria-label={comparisonLabel}
                  onClick={() => {
                    if (stopping) stop();
                    else if (correct) path(asked);
                    else compare(lastResult.chosen);
                  }}
                >
                  {comparisonLabel}
                </button>
              </div>
              <DegreeTiles
                low={low}
                degrees={degrees}
                mode={mode}
                sounding={cue?.route}
                onPick={path}
              />
            </>
          ) : (
            <p>
              {degrees.includes(1)
                ? "Both " +
                  home +
                  " keys count as " +
                  (mode === "solfege" ? "the same answer." : "1.")
                : "Choose from the labelled keys."}
            </p>
          )}
          <span className="visually-hidden now-playing" role="status">
            {cue?.route && comparing
              ? (cue.route === asked ? "You heard: " : "You chose: ") +
                label(cue.route)
              : cue && sound === "single"
                ? "Playing: " + bar
                : ""}
          </span>
        </div>
        <div className="degree-actions" data-graded={graded}>
          <button
            type="button"
            onClick={playNote}
            aria-disabled={!heard || locked}
            aria-keyshortcuts="N"
          >
            Note only
          </button>
          <button
            type="button"
            className={graded ? "" : "filled"}
            aria-keyshortcuts="A"
            aria-disabled={asking}
            onClick={(event) => {
              // Play replaces Next under the finger when a new degree is
              // introduced. Ignore a second tap there, but allow keyboard play.
              const from = introTap.current;
              if (
                intro &&
                from &&
                event.detail &&
                event.timeStamp - from.time < 500 &&
                Math.hypot(event.clientX - from.x, event.clientY - from.y) < 24
              )
                return;
              if (!asking) ask(quiz, played);
            }}
          >
            <span aria-hidden="true">{played ? "↻" : "▶"}</span>{" "}
            {loading && asking
              ? "Loading…"
              : played
                ? "Replay"
                : "Play question"}
          </button>
          {graded && (
            <button type="button" className="filled" onClick={next}>
              Next
            </button>
          )}
        </div>
      </div>
      {panel && (
        <DegreePanels
          panel={panel}
          quiz={quiz}
          score={score}
          mode={mode}
          onClose={() => setPanel(null)}
          onChange={change}
          onMode={(m) => {
            setMode(m);
            savePreference("note-labels", m);
          }}
        />
      )}
    </section>
  );
}
