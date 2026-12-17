import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Note } from "tonal";
import {
  CADENCE_WHEN,
  answerDegree,
  changeDegreeSettings,
  changeScale,
  currentLevel,
  currentStep,
  setDegreeProgressive,
  startDegreeCourse,
  stepDegreeBy,
  degreeTotals,
  fromSavedDegrees,
  nextDegreeQuestion,
  resetDegreeTally,
  toSavedDegrees,
  toggleDegree,
  type CadenceWhen,
  type DegreeQuizState,
  type DegreeTally,
} from "../core/degreeQuiz";
import {
  DEGREE_DRILLS,
  degreeLevelNumber,
  degreePlaceOf,
  finalDegreePlace,
  finalDegreeStep,
  lastDegreeStep,
  newestAt,
  newestStillNeeded,
  nextDegreeLevel,
  previousDegreeLevel,
  towardsMoveOn,
  type DegreeLevel,
  type DegreeStepProgress,
} from "../core/degreeProgress";
import {
  answeredNotes,
  comparisonPlayback,
  hearPlayback,
  introPlayback,
  NOTE_DURATION,
  questionEvents,
  rightAnswerPlayback,
  shownName,
  type Playback,
} from "../core/degreeSchedule";
import {
  DEGREE_INFO,
  DEGREE_SCALES,
  MIN_DEGREES,
  REGISTERS,
  REGISTER_SHIFT,
  SCALE_DEGREES,
  STAT_DEGREES,
  degreeLabel,
  displayNote,
  keyName as nameKey,
  keyScale,
  midiOf,
  placeNote,
  resolution,
  scaleLabel,
  statDegree,
  statLabel,
  type Degree,
  type DegreeScale,
  type Register,
} from "../core/degrees";
import {
  NEWEST_ANSWERS,
  RIGHT_POINTS,
  TO_MOVE_UP,
  WRONG_POINTS,
} from "../core/progress";
import { ROTATIONS, type Rotation } from "../core/quiz";
import type { NoteEvent } from "../core/schedule";
import { accuracy } from "../core/stats";
import { keyEvent, spellKey } from "../core/keys";
import { latestCues } from "../audio/cues";
import type { Cue } from "../audio/piano";
import { audioModule } from "./audioModule";
import { Course, CourseBar, CourseNext, News, Segmented } from "./course";
import { ExerciseIcon } from "./ExerciseIcons";
import { DegreeTiles } from "./DegreeTiles";
import { Keyboard, KeyboardRoom, type LitKey } from "./Keyboard";
import { useScrollRoomForBar } from "./barRoom";
import { askedDegree, degreeShortcutFor } from "./shortcuts";
import {
  DEGREES_KEY,
  loadPreference,
  loadSaved,
  save,
  savePreference,
} from "./storage";

/**
 * Whether the settings were last left open, as a preference. Not under its
 * first name, "degrees-settings-open": earlier versions opened the settings by
 * themselves on a wide screen and stored that there as the learner's choice.
 */
const SETTINGS_OPEN = "degrees-settings-left-open";

type PianoStatus = "idle" | "loading" | "ready" | "error";

const CADENCE_LABELS: Record<CadenceWhen, string> = {
  every: "Before every question",
  "key-change": "Only in a new key",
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

/** A note without its octave: "D" for "D5", "E♭" for "Eb4". */
function noteName(note: string): string {
  return displayNote(Note.pitchClass(note));
}

function tallyText({ answered, correct }: DegreeTally): string {
  if (!answered) return "–";
  return `${correct} of ${answered} (${accuracy(correct, answered)}%)`;
}

/** "Every question" in the summary line, shorter where it can be. */
function keySummary(rotation: Rotation): string {
  if (rotation === "manual") return "same key";
  return rotation === 1 ? "new key each question" : `new key every ${rotation}`;
}

const PRACTICE_OPTIONS: { value: "free" | "progressive"; label: string }[] = [
  { value: "free", label: "Free" },
  { value: "progressive", label: "Progressive" },
];

const OCTAVE_LABELS: Record<Register, string> = {
  low: "Low (G2–F♯3)",
  middle: "Middle (G3–F♯4)",
  high: "High (G4–F♯5)",
};

/**
 * Each step's drills after the first (#156), as the step line names them
 * and as the note on reaching one says what changes. The first, in the
 * middle octave, is the step itself.
 */
const DRILL_NAMES = ["", "low octave", "high octave", "every octave"];
const DRILL_NEWS = [
  "",
  "low octave, a new key every question",
  "high octave, a new key every question",
  "keys and octaves change every question",
];

/** "Major complete". */
function completeText(level: DegreeLevel): string {
  return `${scaleLabel(level)} complete`;
}

/** "Level up! Major complete. Next: Minor." */
function completedText(level: DegreeLevel, next: DegreeLevel | null): string {
  const done = completeText(level);
  return next === null
    ? `${done}!`
    : `Level up! ${done}. Next: ${scaleLabel(next)}.`;
}

/**
 * Where the course is: "Step 2 of 5", with the drill after the first
 * ("Step 2 of 5 · low octave"), or "Major complete"; then the points, from
 * 0, and once a drill has points or right answers on its new degree, those
 * too: "· 7/12 points · 2 re: 2 of 5", as on the interval page.
 */
function stepText(level: DegreeLevel, progress: DegreeStepProgress): string {
  const last = lastDegreeStep(level);
  const { step, points } = progress;
  if (step >= finalDegreeStep(level)) return completeText(level);
  const drill = DRILL_NAMES[progress.drill];
  const where = drill
    ? `Step ${step} of ${last} · ${drill}`
    : `Step ${step} of ${last}`;
  if (points === 0 && progress.newest === 0) {
    return `${where} · 0/${TO_MOVE_UP} points`;
  }
  const counted = `${where} · ${points}/${TO_MOVE_UP} points`;
  const newest = newestAt(level, step);
  return newest !== null && newestStillNeeded(progress, level) > 0
    ? `${counted} · ${degreeLabel(newest)}: ${progress.newest} of ${NEWEST_ANSWERS}`
    : counted;
}

/** What comes after this drill, for `CourseNext`. */
function nextUp(level: DegreeLevel, progress: DegreeStepProgress) {
  const complete = progress.step >= finalDegreeStep(level);
  const adds = newestAt(level, progress.step + 1);
  const after = adds === null ? nextDegreeLevel(level) : null;
  return {
    round: complete ? null : (DRILL_NAMES[progress.drill + 1] ?? null),
    step:
      adds === null
        ? null
        : { number: progress.step + 1, adds: degreeLabel(adds) },
    level: after && {
      number: degreeLevelNumber(after).number,
      name: scaleLabel(after),
    },
  };
}

/** The groups behind "More ▾": all but major and minor, chromatic first. */
const MORE_SCALES = DEGREE_SCALES.filter((s) => s !== "major" && s !== "minor");

/**
 * The scale-degree exercise (#153, #155): chords set a key, a note plays, and
 * you name its degree. After an answer the note settles on the tonic, and
 * the keyboard shows each step.
 */
export function DegreeQuiz() {
  const [quiz, setQuiz] = useState<DegreeQuizState>(
    () => fromSavedDegrees(loadSaved(DEGREES_KEY)) ?? startDegreeCourse(),
  );
  useEffect(() => save(toSavedDegrees(quiz), DEGREES_KEY), [quiz]);
  const [confirmingReset, setConfirmingReset] = useState(false);
  // The answers wait until the question has been heard.
  const [heard, setHeard] = useState(false);
  // What to do is shown until the first question is heard.
  const [started, setStarted] = useState(false);
  const [status, setStatus] = useState<PianoStatus>("idle");
  // While anything sounds, the settings wait.
  const [busy, setBusy] = useState(false);
  // What the keyboard shows, and the line under it says.
  const [lit, setLit] = useState<LitKey[]>([]);
  const [playingText, setPlayingText] = useState("");
  // The degree whose path is sounding, outlined on its answer; only after
  // an answer, so it never gives one away.
  const [sounding, setSounding] = useState<Degree | null>(null);
  const endTimer = useRef<number | null>(null);
  // A new degree's introduction, and the keyboard's lowest note for it:
  // the keyboard shows for it too, until the question it comes before is
  // played (#29).
  const [intro, setIntro] = useState<{
    question: DegreeQuizState["question"];
    low: number;
  } | null>(null);
  // An older playback's cues can't light a key once a newer one starts.
  const latestOnly = useRef(latestCues());
  // A key played on the keyboard after an answer, while it sounds, and the
  // keys lit before it, which come back when it ends (#31).
  const [tapped, setTapped] = useState<number | null>(null);
  const litBeforeTap = useRef<LitKey[] | null>(null);
  // Counts playbacks, so one that waited for the piano can tell whether a
  // newer one started meanwhile (#31).
  const playbacks = useRef(0);
  // The button bar: answers scrolled into view stop above it (#29).
  const bar = useRef<HTMLDivElement>(null);
  useScrollRoomForBar(bar);
  // Folded until the learner opens them, so the question comes first; then
  // as they were left.
  const [settingsOpen, setSettingsOpen] = useState(
    () => loadPreference(SETTINGS_OPEN) === true,
  );

  // Aborted when the page goes, so a slow first load can't play after it.
  const left = useRef(new AbortController());
  useEffect(() => {
    const controller = new AbortController();
    left.current = controller;
    return () => {
      controller.abort();
      if (endTimer.current !== null) window.clearTimeout(endTimer.current);
      void audioModule().then(
        ({ stopPiano }) => stopPiano(),
        () => undefined,
      );
    };
  }, []);

  /** Plays the events, running the cues as their notes sound. */
  async function play(
    events: NoteEvent[],
    playbackCues: Cue[] = [],
    markHeard = true,
  ) {
    // Before the wait for the piano below, in which the last playback's
    // cues could still run (#169).
    const latest = latestOnly.current.latest(playbackCues);
    playbacks.current++;
    litBeforeTap.current = null;
    setTapped(null);
    if (status !== "ready") setStatus("loading");
    setBusy(true);
    setLit([]);
    setPlayingText("");
    setSounding(null);
    if (endTimer.current !== null) window.clearTimeout(endTimer.current);
    try {
      const { loadPiano } = await audioModule();
      const piano = await loadPiano();
      if (left.current.signal.aborted) return;
      piano.play(events, latest);
      setStatus("ready");
      if (markHeard) {
        setHeard(true);
        setStarted(true);
        setIntro(null);
      }
      const end = Math.max(...events.map((e) => e.time + e.duration));
      // The settings wait until the sound is over. What's shown clears on
      // a cue of its own (playShown), on the audio clock like the rest.
      // Another play may have started while this one waited for the piano:
      // its timer goes, so only the latest one's end counts.
      if (endTimer.current !== null) window.clearTimeout(endTimer.current);
      endTimer.current = window.setTimeout(() => setBusy(false), end * 1000);
    } catch {
      setStatus("error");
      setBusy(false);
    }
  }

  /**
   * Plays notes that the keyboard shows: each key lights up with its
   * degree's name as its note starts, and the last stays lit. `whose`
   * says which degree's path each note belongs to, outlined on its answer
   * while it plays; `say` gives the line under the keyboard for each note,
   * if it should change.
   */
  function playShown(
    { events, shown }: Playback,
    whose: (index: number) => Degree,
    say: (index: number) => string | null = () => null,
    markHeard = true,
  ) {
    const cues = shown.map((note, index) => ({
      time: note.start,
      run: () => {
        setLit([{ midi: note.midi, label: shownName(note) }]);
        setSounding(whose(index));
        const text = say(index);
        if (text !== null) setPlayingText(text);
      },
    }));
    // When the last note has finished: no outline, and the line goes. The
    // last key stays lit, to show where the path ended.
    const end = Math.max(...events.map((e) => e.time + e.duration));
    cues.push({
      time: end,
      run: () => {
        setSounding(null);
        setPlayingText("");
      },
    });
    void play(events, cues, markHeard);
  }

  /**
   * After an answer: plays one key's note, lit with its name until it ends,
   * when the keys lit before come back (#31). It stops whatever was
   * playing, as Replay does, and doesn't touch the stats.
   */
  async function playKey(midi: number) {
    latestOnly.current.latest([]);
    const playback = ++playbacks.current;
    if (endTimer.current !== null) window.clearTimeout(endTimer.current);
    // Kept from the first of several keys played one after another.
    litBeforeTap.current ??= lit;
    const note = keyNoteName(midi);
    setLit([{ midi, label: noteName(note) }]);
    setTapped(midi);
    setPlayingText(`Playing: ${displayNote(note)}`);
    setSounding(null);
    setBusy(true);
    if (status !== "ready") setStatus("loading");
    const ended = () => {
      setLit(litBeforeTap.current ?? []);
      litBeforeTap.current = null;
      setTapped(null);
      setPlayingText("");
      setBusy(false);
    };
    try {
      const { loadPiano } = await audioModule();
      const piano = await loadPiano();
      if (left.current.signal.aborted || playback !== playbacks.current) {
        return;
      }
      // As long as the question's note in this exercise.
      const event = keyEvent(note, NOTE_DURATION);
      piano.play([event]);
      setStatus("ready");
      endTimer.current = window.setTimeout(ended, event.duration * 1000);
    } catch {
      setStatus("error");
      ended();
    }
  }

  const { question, settings, lastResult, tally, withCadence } = quiz;
  // A key's note, for playing it and naming it, as the key's scale spells
  // it (#31).
  const scaleOfKey = keyScale(question.tonic, settings.scale);
  function keyNoteName(midi: number): string {
    return spellKey(midi, scaleOfKey);
  }
  const { tonic, place } = question;
  const asked = place.degree;

  /**
   * Play, then Replay: the first time as the question comes (the chords
   * only in a new key, if that's set), and on a replay always with the
   * chords, so the key can be heard again whatever the setting.
   */
  function playQuestion() {
    void play(questionEvents(question, heard || withCadence));
  }

  /** The question's note alone, without the chords. */
  function playNote() {
    void play(questionEvents(question, false));
  }

  /**
   * After an answer: a degree's path to do, in the note asked's octave of
   * the key; for the degree asked, from the note itself.
   */
  function hear(degree: Degree) {
    playShown(hearPlayback(question, degree, settings.scale), () => degree);
  }

  /**
   * After a wrong answer: the path of the degree chosen, then of the note
   * heard, side by side, ending on the right answer.
   */
  function compare(chosen: Degree) {
    const playback = comparisonPlayback(question, chosen);
    playShown(
      playback,
      (index) => (index < playback.chosenSteps ? chosen : asked),
      (index) =>
        index === 0
          ? `You chose: ${degreeLabel(chosen)}`
          : index === playback.chosenSteps
            ? `You heard: ${degreeLabel(asked)}`
            : null,
    );
  }

  /**
   * A right answer replies with the note named, then its path to do if
   * that's on. A wrong one plays nothing by itself: Compare and the degrees
   * are there to hear it.
   */
  function answer(degree: Degree) {
    setQuiz(answerDegree(quiz, degree));
    if (degree === asked) {
      playShown(
        rightAnswerPlayback(tonic, place, settings.resolution, settings.scale),
        () => asked,
      );
    }
  }

  /**
   * A new degree's introduction (#156): the chords, then the degree and
   * its path to do, lit on the keyboard. It isn't the question, so the
   * answers still wait for Play question.
   */
  function introduce(state: DegreeQuizState, added: Degree) {
    const playback = introPlayback(state.question, added);
    setIntro({
      question: state.question,
      low: Math.min(...playback.shown.map((note) => note.midi)),
    });
    playShown(
      playback,
      () => added,
      () => null,
      false,
    );
  }

  /**
   * The next question; first, in progressive practice, the introduction of
   * a degree the last answer brought in, or of a new level's.
   */
  function next() {
    const state = nextDegreeQuestion(quiz);
    setQuiz(state);
    setHeard(false);
    if (state.introduced !== null && currentLevel(state)) {
      introduce(state, state.introduced);
      return;
    }
    void play(questionEvents(state.question, state.withCadence));
  }

  function changePractice(value: "free" | "progressive") {
    const state = setDegreeProgressive(quiz, value === "progressive");
    if (state.question !== quiz.question) setHeard(false);
    setQuiz(state);
  }

  function moveBy(by: 1 | -1) {
    const state = stepDegreeBy(quiz, by);
    setHeard(false);
    setQuiz(state);
  }

  /** A new scale group brings a new question, with its chords. */
  function chooseScale(scale: DegreeScale) {
    const state = changeScale(quiz, scale);
    if (state === quiz) return;
    setHeard(false);
    setQuiz(state);
  }

  function toggle(degree: Degree) {
    const state = toggleDegree(quiz, degree);
    if (state.question !== quiz.question) setHeard(false);
    setQuiz(state);
  }

  // Keyboard shortcuts (shortcuts.ts), with the same rules as the buttons.
  const tabbed = useRef(false);
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === "Tab") tabbed.current = true;
    if (event.defaultPrevented) return;
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest(".settings, input, select, textarea")) return;
    const shortcut = degreeShortcutFor(event);
    if (!shortcut) return;
    if (
      shortcut.kind === "next" &&
      tabbed.current &&
      target?.closest("button, a")
    ) {
      return;
    }
    switch (shortcut.kind) {
      case "degree": {
        const degree = askedDegree(shortcut.degree, settings.degrees);
        if (!heard || degree === null) return;
        if (lastResult) hear(degree);
        else answer(degree);
        break;
      }
      case "play":
        playQuestion();
        break;
      case "note":
        playNote();
        break;
      case "next":
        if (lastResult) next();
        break;
      case "compare":
        if (!lastResult || lastResult.correct) return;
        compare(lastResult.chosen);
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

  // The keyboard shows only after an answer, from the lowest note the
  // question's path, or any degree tapped or compared, can play, so it
  // never moves while they play; or for a new degree's introduction (#29).
  // Before an answer there's nothing on it to give the key away.
  const register = question.register ?? "middle";
  const introduced = intro?.question === question ? intro : null;
  const low = lastResult
    ? Math.min(...answeredNotes(question))
    : introduced?.low;
  // Once answered, every do gets a dot: where each path ends.
  const tonics = lastResult
    ? ([-1, 0, 1] as const).map(
        (octave) =>
          midiOf(placeNote(tonic, { degree: 1, octave })) +
          12 * REGISTER_SHIFT[register],
      )
    : [];
  const level = currentLevel(quiz);
  const step = currentStep(quiz);
  const keyName = nameKey(tonic, settings.scale);
  // The path in words, in the result that's announced once, so a screen
  // reader doesn't speak over the notes a second time.
  const path =
    asked === 1
      ? "Already home."
      : `Path to do: ${resolution(place, settings.scale)
          .map(({ degree }) => DEGREE_INFO[degree].syllable)
          .join(" → ")}.`;

  const total = degreeTotals(tally);
  const more = settings.scale !== "major" && settings.scale !== "minor";
  const askedRows = settings.degrees.map(statDegree);
  const result = lastResult ? { asked, chosen: lastResult.chosen } : null;

  // What just changed, for `News`.
  const news =
    level && step
      ? [
          quiz.enteredLevel &&
            `Level ${degreeLevelNumber(quiz.enteredLevel).number} of ${degreeLevelNumber(quiz.enteredLevel).of}: ${scaleLabel(quiz.enteredLevel)}`,
          quiz.introduced && `New: ${degreeLabel(quiz.introduced)}`,
          quiz.reached === null
            ? null
            : quiz.reached === "complete"
              ? completedText(level, quiz.courseNext)
              : `New: ${DRILL_NEWS[quiz.reached] ?? ""}`,
        ]
      : [];

  return (
    <section
      aria-labelledby="degrees-heading"
      className="quiz-page degree-page"
    >
      <h2 id="degrees-heading">
        <ExerciseIcon exercise="degrees" />
        Scale degrees
      </h2>

      <details
        className="settings"
        open={settingsOpen}
        onToggle={(event) => {
          const open = event.currentTarget.open;
          setSettingsOpen(open);
          savePreference(SETTINGS_OPEN, open);
        }}
      >
        <summary>
          Settings{" "}
          <span className="settings-summary">
            {scaleLabel(settings.scale)}{" "}
            {settings.degrees.map((d) => DEGREE_INFO[d].number).join(" ")} ·{" "}
            {keySummary(settings.keyRotation)}
            {settings.octaveRotation !== "manual"
              ? " · octave changes"
              : settings.octave !== "middle"
                ? ` · ${settings.octave} octave`
                : ""}
          </span>
        </summary>

        <Segmented
          legend="Practice"
          name="degree-practice"
          options={PRACTICE_OPTIONS}
          value={quiz.progressive ? "progressive" : "free"}
          onChange={changePractice}
          disabled={busy}
          hint={
            quiz.progressive
              ? `Starts with do, mi and so and adds the next degree as you earn points: ${RIGHT_POINTS} for each right answer, minus ${WRONG_POINTS} for each wrong one, ${TO_MOVE_UP} to move on. Each step goes through the middle, low and high octaves, then all of them, with the new degree needing ${NEWEST_ANSWERS} right in each. Levels: Major, Minor, Chromatic.`
              : undefined
          }
        />

        <fieldset className="segmented scale-control" disabled={busy}>
          <legend>Scale</legend>
          <div className="segments">
            {(["major", "minor"] as const).map((scale) => (
              <label key={scale}>
                <input
                  type="radio"
                  name="degree-scale"
                  value={scale}
                  checked={settings.scale === scale}
                  onChange={() => chooseScale(scale)}
                />
                {scaleLabel(scale)}
              </label>
            ))}
            <label className={more ? "segment-menu chosen" : "segment-menu"}>
              <select
                aria-label="More scales"
                value={more ? settings.scale : ""}
                onChange={(event) => {
                  const chosen = MORE_SCALES.find(
                    (s) => s === event.target.value,
                  );
                  if (chosen) chooseScale(chosen);
                }}
              >
                <option value="" disabled hidden>
                  More
                </option>
                {MORE_SCALES.map((scale) => (
                  <option key={scale} value={scale}>
                    {scaleLabel(scale)}
                  </option>
                ))}
              </select>
              <span className="segment-arrow" aria-hidden="true">
                ▾
              </span>
            </label>
          </div>
          <p className="segmented-hint">
            The chords set home; the scale gives the notes you can be asked.
          </p>
          <div className="interval-chips" role="group" aria-label="Practise">
            <span className="chips-label" aria-hidden="true">
              Practise
            </span>
            {SCALE_DEGREES[settings.scale].map((degree) => {
              const checked = settings.degrees.includes(degree);
              return (
                <label key={degree} className="chip">
                  <input
                    type="checkbox"
                    aria-label={degreeLabel(degree)}
                    checked={checked}
                    disabled={checked && settings.degrees.length <= MIN_DEGREES}
                    onChange={() => toggle(degree)}
                  />
                  {degreeLabel(degree)}
                </label>
              );
            })}
          </div>
        </fieldset>

        <div className="settings-row">
          <fieldset className="key-picker" disabled={busy}>
            <legend>Key</legend>
            <label>
              Chords
              <select
                value={settings.cadence}
                onChange={(event) => {
                  const cadence = CADENCE_WHEN.find(
                    (c) => c === event.target.value,
                  );
                  if (cadence) {
                    setQuiz(changeDegreeSettings(quiz, { cadence }));
                  }
                }}
              >
                {CADENCE_WHEN.map((when) => (
                  <option key={when} value={when}>
                    {CADENCE_LABELS[when]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Key changes
              <select
                value={String(settings.keyRotation)}
                onChange={(event) => {
                  const keyRotation = parseRotation(event.target.value);
                  if (keyRotation !== undefined) {
                    setQuiz(changeDegreeSettings(quiz, { keyRotation }));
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
          </fieldset>

          <fieldset className="key-picker" disabled={busy}>
            <legend>Octave</legend>
            {/* When the octave changes by itself, the app picks it. */}
            {settings.octaveRotation === "manual" && (
              <label>
                Note in the
                <select
                  value={settings.octave}
                  onChange={(event) => {
                    const octave = REGISTERS.find(
                      (r) => r === event.target.value,
                    );
                    if (octave) {
                      setQuiz(changeDegreeSettings(quiz, { octave }));
                    }
                  }}
                >
                  {REGISTERS.map((r) => (
                    <option key={r} value={r}>
                      {OCTAVE_LABELS[r]}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              Octave changes
              <select
                value={String(settings.octaveRotation)}
                onChange={(event) => {
                  const octaveRotation = parseRotation(event.target.value);
                  if (octaveRotation !== undefined) {
                    setQuiz(changeDegreeSettings(quiz, { octaveRotation }));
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
          </fieldset>

          <fieldset className="key-picker" disabled={busy}>
            <legend>After answering</legend>
            <label className="check">
              <input
                type="checkbox"
                checked={settings.resolution}
                onChange={(event) =>
                  setQuiz(
                    changeDegreeSettings(quiz, {
                      resolution: event.target.checked,
                    }),
                  )
                }
              />
              Play the path to do after a right answer
            </label>
          </fieldset>
        </div>
      </details>

      <Course
        progressive={quiz.progressive}
        onResume={() => changePractice("progressive")}
        disabled={busy}
      >
        {level && step && (
          <>
            <p className="level-line">
              Level {degreeLevelNumber(level).number} of{" "}
              {degreeLevelNumber(level).of} · {scaleLabel(level)}
            </p>
            <div className="step-line">
              <button
                type="button"
                className="step-button"
                aria-label="Step down"
                onClick={() => moveBy(-1)}
                disabled={
                  busy ||
                  (degreePlaceOf(step, level) <= 1 &&
                    !previousDegreeLevel(level))
                }
              >
                ‹
              </button>
              <p role="status">{stepText(level, step)}</p>
              <button
                type="button"
                className="step-button"
                aria-label="Step up"
                onClick={() => moveBy(1)}
                disabled={
                  busy ||
                  (degreePlaceOf(step, level) >= finalDegreePlace(level) &&
                    !nextDegreeLevel(level))
                }
              >
                ›
              </button>
              <CourseBar
                steps={lastDegreeStep(level)}
                step={step.step}
                drills={DEGREE_DRILLS.length}
                drill={step.drill}
                fill={towardsMoveOn(step, level)}
                complete={step.step >= finalDegreeStep(level)}
              />
            </div>
            <CourseNext {...nextUp(level, step)} />
          </>
        )}
      </Course>

      {/* What to do, then how it went, in the same place, so the answers
          and the keyboard under it don't move at an answer. */}
      <div className="result-slot">
        {lastResult ? (
          <p role="status" className={lastResult.correct ? "correct" : "wrong"}>
            {lastResult.correct
              ? `Correct: ${degreeLabel(asked)} (${noteName(question.note)} in ${keyName}). ${path}`
              : `Not quite: it was ${degreeLabel(asked)} (${noteName(question.note)} in ${keyName}). You chose ${degreeLabel(lastResult.chosen)}. ${path}`}
            <News news={news} inResult />
          </p>
        ) : (
          <p className="intro">
            <News news={news} />
            {!started &&
              "The chords set up a home note called do. Listen to the single note, then choose its place in the scale."}
          </p>
        )}
      </div>

      <DegreeTiles
        degrees={settings.degrees}
        disabled={!heard}
        result={result}
        sounding={sounding}
        onPick={(degree) => (lastResult ? hear(degree) : answer(degree))}
      />

      {status === "loading" && <p role="status">Loading piano…</p>}
      {status === "error" && (
        <p role="alert">
          Couldn't load the piano sounds. Check your connection and try again.
        </p>
      )}

      {lastResult && (
        // Only for screen readers, which don't get the play icons that show
        // the same on the degrees.
        <p className="visually-hidden">Tap a degree to hear its path.</p>
      )}

      {/* Every button in one bar, which stays at the bottom of the screen
          while the exercise is in view, where a thumb reaches it. */}
      {low === undefined && <KeyboardRoom />}
      <div className="action-bar keyboard-bar" ref={bar}>
        {low !== undefined && (
          // The keyboard joins the bar, as the buttons after an answer do,
          // so it's in view next to Replay and Compare (#29).
          <div className="bar-keyboard">
            <Keyboard
              low={low}
              lit={lit}
              marked={tonics}
              // Played only after an answer: an introduction's keyboard is
              // a picture.
              playable={
                lastResult
                  ? {
                      name: (midi) => displayNote(keyNoteName(midi)),
                      play: (midi) => void playKey(midi),
                      pressed: tapped,
                    }
                  : undefined
              }
            />
            {/* Always there with the keyboard, so the bar doesn't change
                height as sounds start and end. */}
            <p role="status" className="now-playing">
              {playingText}
            </p>
          </div>
        )}
        {/* Both are always there, so nothing moves after an answer. */}
        <div className="controls pair">
          <button
            type="button"
            className="tonal"
            onClick={playNote}
            data-key="N"
            aria-keyshortcuts="N"
          >
            Hear the note
          </button>
          <button
            type="button"
            className="tonal"
            onClick={() => {
              if (lastResult) compare(lastResult.chosen);
            }}
            disabled={!lastResult || lastResult.correct}
            data-key="C"
            aria-keyshortcuts="C"
          >
            Compare
          </button>
        </div>
        <div className="controls action-row">
          <button
            type="button"
            className={heard ? "tonal" : "filled"}
            onClick={playQuestion}
            data-key="A"
            aria-keyshortcuts="A"
          >
            {heard ? "Replay question" : "Play question"}
          </button>
          {lastResult && (
            <button
              type="button"
              className="filled"
              onClick={next}
              data-key="Space"
              aria-keyshortcuts="Space Enter"
            >
              Next question
            </button>
          )}
        </div>
      </div>

      <h3>Your stats</h3>
      <p data-testid="totals">
        {total.answered} answered, {total.correct} correct (
        {accuracy(total.correct, total.answered)}%)
      </p>
      {total.answered > 0 && !confirmingReset && (
        <button
          type="button"
          className="reset"
          onClick={() => setConfirmingReset(true)}
        >
          Reset stats
        </button>
      )}
      {confirmingReset && (
        <div className="confirm" role="group" aria-label="Reset stats">
          <p>
            Reset your scale-degree stats on this device? This can't be undone.
          </p>
          <button
            type="button"
            className="filled"
            onClick={() => {
              setQuiz(resetDegreeTally(quiz));
              setConfirmingReset(false);
            }}
          >
            Reset
          </button>
          <button type="button" onClick={() => setConfirmingReset(false)}>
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
            {STAT_DEGREES.filter(
              (degree) => askedRows.includes(degree) || tally[degree].answered,
            ).map((degree) => (
              <tr key={degree}>
                <th scope="row">{statLabel(degree)}</th>
                <td>{tallyText(tally[degree])}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
