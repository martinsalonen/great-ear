import { useEffect, useEffectEvent, useRef, useState } from "react";
import {
  CHORD_LEVELS,
  INTRODUCED_AFTER,
  finalChordStep,
  towardsMoveOn,
} from "../core/chordProgress";
import {
  answerChord,
  currentChordLevel,
  currentChordStep,
  fromSavedChords,
  nextChordQuestion,
  startChordCourse,
  toSavedChords,
  type ChordQuizState,
} from "../core/chordQuiz";
import {
  comparisonParts,
  endOf,
  eventsOf,
  keySteps,
  partAt,
  qualityParts,
  questionParts,
  rightAnswerParts,
  type ChordPart,
} from "../core/chordSchedule";
import {
  GROUP_LABELS,
  INVERSIONS,
  INVERSION_LABELS,
  QUALITY_INFO,
  chordSymbol,
  displayNote,
  displayNoteInOctave,
  lowestNote,
  midiOf,
  notesText,
  playedInversion,
  questionNotes,
  type ChordQuality,
} from "../core/chords";
import { RIGHT_POINTS, TO_MOVE_UP, WRONG_POINTS } from "../core/progress";
import type { KeyNote } from "../core/schedule";

import { Keyboard } from "./Keyboard";
import { chordShortcutFor } from "./shortcuts";
import { CHORDS_KEY, loadPreference, loadSaved, save } from "./storage";

import { keyEvent, majorScaleOf, spellKey } from "../core/keys";
import { usePianoSequence } from "./usePianoSequence";
import { PracticeTools, ListeningWave } from "./IntervalGuide";
import { type Panel } from "./IntervalDialog";

import { readLabelMode } from "./intervalLabels";
import { keysFrom, isWhite } from "./keyboardLayout";
import { ChordPanel } from "./ChordPanel";
import { stepText } from "./chordStep";
import {
  tag,
  word,
  tones,
  neighbour,
  explain,
  qualityName,
} from "./chordLabels";
import "./ChordStudy.css";

const DRILL_NEWS = [
  "",
  "together, a new root every question",
  "any inversion",
  "inversions and octaves change every question",
];

function newText(introduced: ChordQuality, firstStep: boolean): string {
  const from = INTRODUCED_AFTER[introduced];
  const label = QUALITY_INFO[introduced].label;
  return firstStep && from ? `${QUALITY_INFO[from].label} and ${label}` : label;
}
function playingText(
  part: ChordPart,
  asked: ChordQuality,
  chosen: ChordQuality,
): string {
  const label = QUALITY_INFO[part.quality].label;
  if (part.quality === asked) return `${label}, the one asked`;
  const yours = part.quality === chosen ? ", your choice" : "";
  return `${label} (${part.notes.map(displayNoteInOctave).join(" ")})${yours}`;
}
function initialQuiz() {
  return fromSavedChords(loadSaved(CHORDS_KEY)) ?? startChordCourse();
}
type Frame = { time: number; part: ChordPart | null; notes: KeyNote[] };
function ExampleIcon() {
  return (
    <span className="ch-status example">
      <svg
        viewBox="0 0 28 28"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        aria-hidden="true"
      >
        <path d="M7 12v4h3l4 4V8l-4 4Z" fill="currentColor" />
        <path d="M17 11a4 4 0 0 1 0 6M20 9a7 7 0 0 1 0 10" />
      </svg>
    </span>
  );
}

function SoundIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M6 4a1 1 0 0 1 1.6-.9l13 8a1 1 0 0 1 0 1.8l-13 8A1 1 0 0 1 6 20z" />
    </svg>
  );
}

export function ChordQuiz() {
  const [quiz, setQuiz] = useState(initialQuiz);
  const [mode, setMode] = useState(() =>
    readLabelMode(loadPreference("note-labels")),
  );
  const [panel, setPanel] = useState<Panel | null>(null);

  const [preview, setPreview] = useState(true);
  const [example, setExample] = useState<ChordQuality | null>(() =>
    quiz.settings.chosen.length > 2 ? quiz.introduced : null,
  );
  const [heard, setHeard] = useState(false);
  const [audio, setAudio] = useState<
    "question" | "audition" | "compare" | "single" | null
  >(null);
  const [frame, setFrame] = useState<Frame | null>(null);
  const [error, setError] = useState("");
  // The course can introduce a quality at grading. Keep the options and keyboard stable until Next.
  const [frozen, setFrozen] = useState<readonly ChordQuality[] | null>(null);
  const [delta, setDelta] = useState<number | null>(null);
  const lastTap = useRef<{ q: ChordQuality; time: number } | null>(null);
  const { stopSequence, playSequence } = usePianoSequence();
  const { settings, question, lastResult } = quiz;
  const step = currentChordStep(quiz),
    level = currentChordLevel(quiz);

  const graded = !!lastResult;
  const ready = preview && !graded;
  const unlocked = ready || graded;
  const busy = audio === "question";
  const loading = busy && !heard;
  const choices = frozen ?? settings.chosen;
  const asked = question.quality;
  const exampleQ = example && choices.includes(example) ? example : choices[0]!;
  const active = ready
    ? {
        ...question,
        root: "C" as const,
        octave: 4 as const,
        shift: 0 as const,
        quality: exampleQ,
      }
    : question;
  const focus = frame?.part?.quality ?? active.quality;
  const wrong = !!lastResult && !lastResult.correct;
  const compareWith =
    wrong && focus === asked
      ? lastResult.chosen
      : wrong && focus === lastResult.chosen
        ? asked
        : neighbour(focus, choices);
  const current = tones(active, focus),
    other = tones(active, compareWith);
  const changed = current.filter((t) => !other.some((x) => x.midi === t.midi));
  const ghost = other.filter((t) => !current.some((x) => x.midi === t.midi));
  const marks = wrong && (focus === asked || focus === lastResult.chosen);
  const low = lowestNote(active, choices);
  const count = isWhite(low) ? 8 : 9;
  const span = keysFrom(low, count);
  const wide = choices.some((k) =>
    questionNotes(active, k).some(
      (n) => ![...span.whites, ...span.blacks].includes(midiOf(n)),
    ),
  );
  const layout = wide ? keysFrom(low) : span;
  const place = (midi: number) =>
    (100 *
      (layout.whites.filter((m) => m < midi).length +
        (isWhite(midi) ? 0.5 : 0))) /
    layout.whites.length;
  const half =
    (ready || marks) &&
    changed.length === 1 &&
    ghost.length === 1 &&
    Math.abs(changed[0]!.midi - ghost[0]!.midi) === 1;
  const bracket = half
    ? [place(changed[0]!.midi), place(ghost[0]!.midi)].sort((a, b) => a - b)
    : [];
  const scale = majorScaleOf(active.root);
  const pitch = (midi: number) =>
    [...current, ...other].find((t) => t.midi === midi)?.note ??
    spellKey(midi, scale);
  const ringing = (midi: number) => !!frame?.notes.some((n) => n.midi === midi);
  const starter =
    choices.length === 2 && choices.includes("M") && choices.includes("m");
  const title = starter ? "Major or minor?" : GROUP_LABELS[settings.group];
  const auditioning =
    graded && frame?.part && focus !== asked && audio !== "compare";
  const pending =
    !graded || wrong || !level
      ? null
      : quiz.reached === "complete"
        ? GROUP_LABELS[level] + " complete"
        : quiz.introduced
          ? "Next up · " + qualityName(quiz.introduced)
          : quiz.reached !== null
            ? "Next up · " + DRILL_NEWS[quiz.reached]
            : null;
  const root = displayNote(active.root);
  const voiced =
    INVERSION_LABELS[INVERSIONS[playedInversion(focus, active.inversion)] ?? 0];
  const instruction = auditioning
    ? "Playing " + qualityName(focus).toLowerCase()
    : frame?.part && audio === "compare"
      ? focus === asked
        ? "Correct answer"
        : "Your choice"
      : ready
        ? "Hear an example"
        : wrong
          ? "It was " + qualityName(asked).toLowerCase() + "."
          : "Correct! " + qualityName(asked);
  const noteName = frame?.notes[0]?.note;
  const voicedMode = frame?.part?.sound ?? active.sound;
  const rail =
    audio === "single" && noteName
      ? displayNoteInOctave(noteName)
      : frame?.part
        ? voicedMode === "broken"
          ? "Broken"
          : "Together"
        : "Tap any key";
  const detail = explain(focus, compareWith, mode);
  const news =
    level && step && (graded || (ready && quiz.enteredLevel))
      ? [
          quiz.enteredLevel &&
            `Level ${CHORD_LEVELS.indexOf(quiz.enteredLevel) + 1} of ${CHORD_LEVELS.length}: ${GROUP_LABELS[quiz.enteredLevel]}`,
          quiz.introduced &&
            "New: " + newText(quiz.introduced, step.step === 1),
          !graded || quiz.reached === null
            ? null
            : quiz.reached === "complete"
              ? quiz.courseNext
                ? `Level up! ${GROUP_LABELS[level]} complete. Next: ${GROUP_LABELS[quiz.courseNext]}.`
                : GROUP_LABELS[level] + " complete!"
              : "New: " + DRILL_NEWS[quiz.reached],
        ]
      : [];
  const answeredNotes = questionNotes(question);
  const response = lastResult
    ? (lastResult.correct ? "Correct: " : "Not quite: it was ") +
      qualityName(asked) +
      ", " +
      chordSymbol(question.root, asked) +
      " (" +
      notesText(answeredNotes) +
      "). " +
      (wrong ? "You chose " + qualityName(lastResult.chosen) + ". " : "") +
      "On the piano: " +
      answeredNotes.map(displayNoteInOctave).join(" ") +
      ", " +
      INVERSION_LABELS[
        INVERSIONS[playedInversion(asked, question.inversion)] ?? 0
      ]?.toLowerCase() +
      "."
    : "";
  useEffect(() => {
    save(toSavedChords(quiz), CHORDS_KEY);
  }, [quiz]);
  function stop() {
    stopSequence();
    setAudio(null);
    setFrame(null);
    setError("");
  }
  function finish(msg: string) {
    setError(msg);
    setAudio(null);
    setFrame(null);
  }
  function play(parts: ChordPart[], type: "question" | "audition" | "compare") {
    const events = eventsOf(parts);
    const cues =
      type === "question"
        ? []
        : keySteps(parts).map(({ time, notes }) => ({
            time,
            notes: notes ?? [],
            part: partAt(parts, time),
          }));
    setError("");
    setFrame(null);
    setAudio(type);
    void playSequence<Frame>(
      { events, cues, end: endOf(events) },
      setFrame,
      (msg) => {
        finish(msg);
        if (type === "question" && msg) setHeard(false);
      },
      () => {
        if (type === "question") setHeard(true);
      },
    );
  }
  function playKey(midi: number) {
    const note = pitch(midi),
      event = keyEvent(note, 1);
    setError("");
    setFrame(null);
    setAudio("single");
    void playSequence<Frame>(
      {
        events: [event],
        cues: [{ time: 0, part: null, notes: [{ midi, note }] }],
        end: 1,
      },
      setFrame,
      finish,
    );
  }
  function ask(state: ChordQuizState = quiz) {
    if (loading) return;
    setHeard(false);
    setPreview(false);
    setExample(null);
    play(questionParts(state.question), "question");
  }
  function showExample(state: ChordQuizState) {
    setHeard(false);
    setPreview(true);
    setFrozen(null);
    setExample(
      state.introduced &&
        state.settings.chosen.includes(state.introduced) &&
        state.settings.chosen.length > 2
        ? state.introduced
        : null,
    );
  }
  function next() {
    const state = nextChordQuestion(quiz);
    stop();
    setQuiz(state);
    setFrozen(null);
    if (state.introduced && currentChordLevel(state)) showExample(state);
    else ask(state);
  }
  function pick(q: ChordQuality, time: number) {
    if (ready) {
      setExample(q);
      play(qualityParts(active, q), "audition");
      return;
    }
    if (graded) {
      if (lastTap.current?.q === q && time - lastTap.current.time < 350) return;
      play(qualityParts(question, q), "audition");
      return;
    }
    if (!heard) return;
    lastTap.current = { q, time };
    const state = answerChord(quiz, q);
    setFrozen(choices);
    setQuiz(state);
    setDelta(
      !step
        ? null
        : q === asked
          ? Math.min(RIGHT_POINTS, TO_MOVE_UP - step.points)
          : -Math.min(step.points, WRONG_POINTS),
    );
    if (q === asked) play(rightAnswerParts(question), "audition");
    else stop();
  }
  function compare() {
    if (wrong) play(comparisonParts(question, lastResult.chosen), "compare");
  }
  function update(state: ChordQuizState) {
    stop();
    if (
      state.question !== question ||
      state.settings !== settings ||
      state.progressive !== quiz.progressive
    ) {
      if (!state.lastResult) showExample(state);
    }
    setQuiz(state);
  }
  function open(panel: Panel) {
    stop();
    setPanel(panel);
  }
  const tabbed = useRef(false);
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === "Tab") tabbed.current = true;
    if (panel || event.defaultPrevented) return;
    // The previously clicked answer can keep focus when Next starts a new
    // question. Block the browser's native repeat click as well as shortcuts.
    if (event.repeat && (event.key === "Enter" || event.code === "Space")) {
      event.preventDefault();
      return;
    }
    if (
      (event.key === " " || event.key === "Enter") &&
      event.target instanceof Element &&
      (event.target.closest('a,[aria-haspopup="dialog"]') ||
        (tabbed.current && event.target.closest("button,[role=button]")))
    )
      return;
    const k = chordShortcutFor(event);
    if (!k) return;
    event.preventDefault();
    if (k.kind === "answer") {
      const q = choices[k.index];
      if (q) pick(q, event.timeStamp);
    }
    if (k.kind === "compare") compare();
    if (k.kind === "play") {
      if (unlocked) play(qualityParts(active, active.quality), "audition");
      else ask();
    }
    if (k.kind === "next") {
      if (graded) next();
      else ask();
    }
  });
  useEffect(() => {
    const listen = (e: KeyboardEvent) => onKey(e);
    document.addEventListener("keydown", listen);
    const pointer = () => {
      tabbed.current = false;
    };
    document.addEventListener("pointerdown", pointer);
    return () => {
      document.removeEventListener("keydown", listen);
      document.removeEventListener("pointerdown", pointer);
    };
  }, []);
  return (
    <section
      className="ch-study exercise-chords"
      aria-labelledby="chords-heading"
    >
      <PracticeTools open={open} />
      <div
        className="ch-grid"
        data-starter={starter}
        data-count={choices.length}
        data-view={ready ? "example" : graded ? "grade" : "quiz"}
      >
        <div className="ch-top">
          <div className="ch-meta">
            <span className="ch-step">
              {level && step && step.step < finalChordStep(level)
                ? "Step " + step.step
                : "Chords"}
              <span className="visually-hidden">
                {" · "}
                {active.sound === "broken" ? "Broken" : "Together"}
              </span>
            </span>
            <button
              className="ch-progress"
              onClick={() => open("course")}
              aria-haspopup="dialog"
              aria-label={
                "Your course, " +
                (level && step ? stepText(level, step) : "Free practice")
              }
            >
              {level && step
                ? step.step >= finalChordStep(level)
                  ? "Complete"
                  : step.points + " / " + TO_MOVE_UP + " points"
                : "Free practice"}
              <svg
                width="16"
                height="16"
                viewBox="0 0 16 16"
                stroke="currentColor"
                fill="none"
                strokeWidth="2"
                aria-hidden="true"
              >
                <path d="m2 5 6 6 6-6" />
              </svg>
              {step && level && (
                <i>
                  <b
                    style={{ width: 100 * towardsMoveOn(step, level) + "%" }}
                  />
                </i>
              )}
            </button>
          </div>
          <h2 id="chords-heading">{title}</h2>
        </div>
        <div className="ch-wave">
          <ListeningWave active={!!audio} />
        </div>
        <div className="ch-feedback">
          <p className="visually-hidden" role="status">
            {response}
            {news.map(
              (n) =>
                n && (
                  <span key={n} className="announcement">
                    {n}
                  </span>
                ),
            )}
          </p>

          {error ? (
            <p role="alert">{error}</p>
          ) : unlocked ? (
            <>
              <div className="ch-result">
                <h3>
                  {ready ? (
                    <button
                      className="ch-example-action"
                      title="Hear an example (A)"
                      aria-keyshortcuts="A"
                      onClick={() => pick(exampleQ, performance.now())}
                    >
                      <ExampleIcon />
                      {instruction}
                    </button>
                  ) : auditioning || audio === "compare" ? (
                    <ExampleIcon />
                  ) : (
                    <span className={"ch-status " + (wrong ? "bad" : "good")}>
                      {wrong ? "×" : "✓"}
                    </span>
                  )}
                  {!ready && instruction}
                </h3>
                {ready ? (
                  <span className="ch-points">Not scored</span>
                ) : step &&
                  level &&
                  step.step < finalChordStep(level) &&
                  delta !== null &&
                  (delta || wrong) ? (
                  <span
                    className="ch-points"
                    data-tone={wrong ? "miss" : "right"}
                  >
                    {delta
                      ? (delta > 0 ? "+" : "−") +
                        Math.abs(delta) +
                        (Math.abs(delta) === 1 ? " point" : " points")
                      : "Still 0 points"}
                  </span>
                ) : null}
              </div>
              <p>
                {pending ??
                  (graded && !wrong && !auditioning && choices.length > 2
                    ? voiced + " · " + notesText(current.map((t) => t.note))
                    : detail)}
              </p>
            </>
          ) : (
            <p>
              {busy
                ? active.sound === "broken"
                  ? "Listen: notes one by one, then together."
                  : "Listen: all notes sound together."
                : heard
                  ? "Which did you hear?"
                  : "Tap Replay to hear the chord again."}
            </p>
          )}
        </div>
        {unlocked && (
          <div className="ch-visual">
            <div className="ch-score" data-notes={current.length}>
              <div className="ch-symbol">
                <strong>
                  {root} {qualityName(focus).toLowerCase()}
                </strong>
                {active.inversion > 0 && <small>{voiced}</small>}
              </div>
              {current.map((t) => {
                const hi =
                  changed.includes(t) &&
                  (!graded || marks || focus === asked || starter);
                return (
                  <span
                    key={t.midi}
                    className="ch-pitch"
                    data-highlight={
                      hi
                        ? marks || (graded && focus === asked)
                          ? focus === asked
                            ? "right"
                            : "miss"
                          : "change"
                        : "none"
                    }
                    data-ring={ringing(t.midi)}
                  >
                    <b>{displayNoteInOctave(t.note)}</b>
                    <small>{word(t.interval, mode)}</small>
                  </span>
                );
              })}
            </div>
            <div
              className="ch-board printed-keys"
              data-dense={marks && changed.length > 1}
            >
              <div className="ch-rail">
                {half && (
                  <div
                    className="ch-distance"
                    style={{
                      left: bracket[0] + "%",
                      width: bracket[1]! - bracket[0]! + "%",
                    }}
                  >
                    <span
                      style={{
                        left:
                          "clamp(" +
                          String(40 - bracket[0]! * 2.75) +
                          "px,50%," +
                          String((100 - bracket[0]!) * 2.75 - 40) +
                          "px)",
                      }}
                    >
                      Half step
                    </span>
                  </div>
                )}
                <span
                  className={audio === "single" ? "ch-single" : ""}
                  style={
                    half && bracket[1]! > 50 ? { left: "4%" } : { right: "4%" }
                  }
                >
                  {rail}
                </span>
              </div>
              <Keyboard
                low={low}
                ninths={wide}
                lit={[]}
                playable={{
                  pressed:
                    audio === "single" && noteName ? midiOf(noteName) : null,
                  play: playKey,
                  name: (m) => displayNoteInOctave(pitch(m)),
                }}
                guide={(m) => {
                  const part = current.find((t) => t.midi === m);
                  const alt = ghost.find((t) => t.midi === m);
                  if (!part && !alt) return;
                  const t = part ?? alt!;
                  const diff = alt || changed.some((x) => x.midi === m);
                  const isGoal = focus === asked ? !!part : !part;
                  const role =
                    marks && diff
                      ? isGoal
                        ? "target"
                        : "mistake"
                      : graded && focus === asked && diff && part
                        ? "target"
                        : undefined;
                  if (!part && !marks && !ready) return;
                  const label = tag(t.interval, mode);
                  return {
                    ...label,
                    // Use the quieter Scale Degrees label for the comparison
                    // note until it belongs to the chord or a graded answer.
                    degree: part || role ? label.degree : undefined,
                    role,
                    sounding: ringing(m),
                  };
                }}
              />
            </div>
          </div>
        )}
        <div className="ch-actions">
          {unlocked && (
            <div className="ch-hint">
              <p>
                {ready
                  ? "Try an example or start the quiz."
                  : "Play a key or replay a chord."}
              </p>
              {wrong && (
                <button
                  className="ch-outline ch-compare"
                  data-sound={audio === "compare"}
                  aria-keyshortcuts="C"
                  title="Compare (C)"
                  onClick={compare}
                >
                  <SoundIcon />
                  Compare
                </button>
              )}
            </div>
          )}
          <div className="ch-choices" role="group" aria-label="Answers">
            {choices.map((q, i) => {
              const right = graded && q === asked,
                miss = wrong && q === lastResult.chosen;
              const sounding = unlocked && frame?.part?.quality === q;
              return (
                <button
                  key={q}
                  className="ch-option"
                  title={`${qualityName(q)} (${i + 1}${right ? " or A" : ""})`}
                  aria-description={graded ? "Play this chord" : undefined}
                  aria-keyshortcuts={right ? `${i + 1} A` : String(i + 1)}
                  aria-pressed={
                    ready
                      ? exampleQ === q
                      : graded
                        ? lastResult.chosen === q
                        : undefined
                  }
                  data-grade={right ? "right" : miss ? "miss" : "none"}
                  data-sound={sounding}
                  aria-disabled={!unlocked && !heard}
                  onClick={() => pick(q, performance.now())}
                >
                  {(right || miss) && (
                    <span
                      className={"ch-status " + (right ? "good" : "bad")}
                      aria-hidden="true"
                    >
                      {right ? "✓" : "×"}
                    </span>
                  )}
                  <span className="ch-label">
                    <span className="ch-quality">{qualityName(q)}</span>
                    <small className="ch-sub" aria-hidden="true">
                      {unlocked && (
                        <span className="ch-play">
                          <SoundIcon />
                        </span>
                      )}
                      <span>
                        {ready
                          ? "Hear example"
                          : right
                            ? "Correct answer"
                            : miss
                              ? "Your answer"
                              : graded
                                ? "Hear chord"
                                : "Answer"}
                      </span>
                    </small>
                  </span>
                  <span className="visually-hidden">
                    {ready
                      ? " example"
                      : right
                        ? ", correct answer"
                        : miss
                          ? ", your answer, incorrect"
                          : graded
                            ? ", play"
                            : ""}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="ch-controls">
            {graded ? (
              <button
                className="ch-main"
                title="Next (Space or Enter)"
                aria-keyshortcuts="Space Enter"
                onClick={(event) => {
                  if (
                    event.detail > 0 &&
                    lastTap.current &&
                    "pointerType" in event.nativeEvent &&
                    event.nativeEvent.pointerType === "touch" &&
                    performance.now() - lastTap.current.time < 350
                  )
                    return;
                  next();
                }}
              >
                <svg
                  viewBox="0 0 20 20"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M2.5 10H17m-6-6 6 6-6 6" />
                </svg>
                Next
              </button>
            ) : (
              <button
                className="ch-main"
                aria-label={ready ? "Start quiz" : "Replay"}
                aria-disabled={loading}
                onClick={() => ask()}
                title={ready ? "Start quiz (Space or Enter)" : "Replay (A)"}
                aria-keyshortcuts={ready ? "Space Enter" : "A Space Enter"}
              >
                {ready ? (
                  <>
                    <SoundIcon />
                    Start quiz
                  </>
                ) : loading ? (
                  "Loading…"
                ) : (
                  <>
                    <svg
                      viewBox="0 0 20 20"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M3 3.5V8h4.5M3.4 8a7 7 0 1 1-.4 3.5" />
                    </svg>
                    Replay
                  </>
                )}
              </button>
            )}
          </div>
        </div>
        <span className="visually-hidden" role="status">
          {frame?.part && lastResult
            ? "Playing: " + playingText(frame.part, asked, lastResult.chosen)
            : audio === "single"
              ? rail
              : ready
                ? detail
                : !graded
                  ? busy
                    ? "Listening"
                    : heard
                      ? "Choose an answer"
                      : "Replay to continue"
                  : ""}
        </span>
      </div>
      <p className="sample-credit">
        Salamander Grand Piano · Alexander Holm ·{" "}
        <a href="https://creativecommons.org/licenses/by/3.0/">CC BY 3.0</a>
      </p>
      {panel && (
        <ChordPanel
          panel={panel}
          current={quiz}
          labels={mode}
          setLabels={setMode}
          apply={update}
          onClose={() => setPanel(null)}
        />
      )}
    </section>
  );
}
