import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
} from "react";
import { Note } from "tonal";
import {
  ALL_INTERVALS,
  NINTHS,
  WAYS,
  OCTAVES,
  SCALES,
  SCALE_INFO,
  SCALE_INTERVALS,
  intervalLabel,
  intervalQuestion,
  type DirectionMode,
  type Interval,
  type IntervalName,
  type IntervalQuestion,
  type Octave,
  type Scale,
  type Sound,
  type Way,
} from "../core/intervals";
import {
  answerQuestion,
  askedIntervals,
  changeIntervals,
  changeMode,
  changeOctave,
  changeRotation,
  changeScale,
  changeSound,
  stepBy,
  currentProgress,
  nextQuestion,
  randomKey,
  resetTally,
  ROTATIONS,
  MIN_CHOSEN,
  startQuiz,
  setProgressive,
  toggleInterval,
  totals,
  wholeScale,
  wholeScaleChosen,
  type IntervalTally,
  type QuizState,
  type Rotation,
} from "../core/quiz";
import {
  comparison,
  keySteps,
  questionEvents,
  sequenceEvents,
  type KeyNote,
  type NoteEvent,
  type Playback,
} from "../core/schedule";
import {
  firstHarmonicLesson,
  previewFor,
  previewNotes,
  splitNotes,
  type Demonstration,
  type HarmonicPreview,
} from "../core/harmonic";
import { accuracy } from "../core/stats";
import { keyEvent, majorScaleOf, spellKey } from "../core/keys";
import { fromSaved, toSaved } from "../core/saved";
import {
  NEWEST_ANSWERS,
  RIGHT_POINTS,
  TO_MOVE_UP,
  WRONG_POINTS,
  knownIntervals,
  ladder,
  levelOf,
  newIn,
  nextLevel,
  previousLevel,
  drillsFor,
  nextDrill,
  rotationAt,
  drillOf,
  finalPlace,
  finalStep,
  lastStep,
  placeOf,
  newestInterval,
  newestToMoveUp,
  stepNewest,
  towardsMoveUp,
  type Level,
  type StepProgress,
  type Drill,
} from "../core/progress";
import { latestCues } from "../audio/cues";
import type { Cue } from "../audio/piano";
import { audioModule } from "./audioModule";
import { Course, CourseBar, CourseNext, ResultSlot, Segmented } from "./course";
import { ActionBar, AnswerTile, QuestionActions } from "./Exercise";
import { Keyboard, type KeyGuide, type LitKey } from "./Keyboard";
import { intervalNote, readLabelMode } from "./intervalLabels";
import { ExerciseIcon } from "./ExerciseIcons";
import {
  Gear,
  IntervalReadout,
  LabelSettings,
  ListeningWave,
  Verdict,
} from "./IntervalGuide";
import "./Intervals.css";
import { PlayIcon } from "./PlayIcon";
import { keyLabel, shortcutFor } from "./shortcuts";
import {
  hasSaved,
  loadPreference,
  loadSaved,
  save,
  savePreference,
} from "./storage";

/**
 * Whether the settings were last left open, as a preference. Not under its
 * first name, "settings-open": earlier versions opened the settings by
 * themselves on a wide screen and stored that there as the learner's choice.
 */
const SETTINGS_OPEN = "settings-left-open";
const LABELS = "note-labels";

/** Whether the piano's samples have loaded. */
type PianoStatus = "idle" | "loading" | "ready" | "error";

const MODES: { value: DirectionMode; label: string }[] = [
  { value: "ascending", label: "Ascending" },
  { value: "descending", label: "Descending" },
  { value: "both", label: "Both" },
];

/** "F#" → "F♯", "Bb" → "B♭": note names as they're printed. */
function displayNote(name: string): string {
  return name.charAt(0) + name.slice(1).replace(/#/g, "♯").replace(/b/g, "♭");
}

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

const SOUND_OPTIONS: { value: Sound; label: string; detail: string }[] = [
  { value: "melodic", label: "Melodic", detail: "one after the other" },
  { value: "harmonic", label: "Harmonic", detail: "at the same time" },
];

const PRACTICE_OPTIONS: { value: "free" | "progressive"; label: string }[] = [
  { value: "free", label: "Free" },
  { value: "progressive", label: "Progressive" },
];

/** Direction changes are shown on the level line. The step line has
 * room for the register when the drill moves out of the middle octave. */
function registerName(drill: Drill) {
  switch (drill.register) {
    case 2:
      return "low octave";
    case 4:
      return "high octave";
    case null:
      return "every octave";
    case 3:
      return "";
  }
}

function roundName(drill: Drill) {
  return registerName(drill) || (drill.mode && MODE_SUMMARY[drill.mode]);
}

function drillNews(drill: Drill) {
  if (drill.register === null) return "roots and octaves change every question";
  if (drill.register === 3) return roundName(drill);
  return `${registerName(drill)}, roots change every question`;
}

function levelName({ scale }: Level): string {
  return SCALE_INFO[scale].label;
}

/** Name the new group and the intervals the learner hasn't mastered yet. */
function arrivalText(level: Level, quiz: QuizState): string {
  const added = newIn(level.scale, knownIntervals(quiz.progress, level.track));
  const adds =
    added.length > 0 && added.length < ladder(level.scale).length
      ? ` (adds ${added
          .map(
            (name) => ALL_INTERVALS.find((i) => i.name === name)?.short ?? name,
          )
          .join(", ")})`
      : "";
  const at = levelOf(level.scale, level.track);
  return at
    ? `Level ${at.number} of ${at.of}: ${levelName(level)}${adds}`
    : `New group: ${SCALE_INFO[level.scale].label}${adds}`;
}

/** A level's name and that it's complete: "Major complete". */
function completeText(level: Level): string {
  return `${levelName(level)} complete`;
}

/**
 * The note on completing a level: "Level up! Major complete.
 * Next: Minor." Harmonically, or off the course, there are no
 * levels: "Major complete! Next: Minor."
 */
function completedText(level: Level, next: Level | null): string {
  const done = completeText(level);
  if (next === null) return `${done}!`;
  return levelOf(level.scale, level.track)
    ? `Level up! ${done}. Next: ${levelName(next)}.`
    : `${done}! Next: ${levelName(next)}.`;
}

/**
 * Where progressive practice is: "Step 2 of 6", with the register outside
 * the middle octave ("Step 2 of 6 · low octave"), or "Major complete"; then
 * the points, from 0 (#14), and once a drill has points or right answers on
 * its new interval, those too, counted up: "· 7/12 points · Major 3rds: 2
 * of 5" (#137). The new interval's count goes once it has its answers. The
 * top step says ", all of them" only in the middle octave. The longest
 * line fits in two lines on a 360 px phone
 * (#148).
 */
function stepText(scale: Scale, track: Sound, progress: StepProgress): string {
  const last = lastStep(scale);
  const { step, points } = progress;
  if (step >= finalStep(scale)) return completeText({ scale, track });
  const drill = registerName(rotationAt(scale, progress, track));
  const where = drill
    ? `Step ${step} of ${last} · ${drill}`
    : step >= last
      ? `Step ${step} of ${last}, all of them`
      : `Step ${step} of ${last}`;
  if (points === 0 && progress.newest === 0) {
    return `${where} · 0/${TO_MOVE_UP} points`;
  }
  const counted = `${where} · ${points}/${TO_MOVE_UP} points`;
  const name = stepNewest(progress, scale);
  return name !== null && newestToMoveUp(progress, scale) > 0
    ? `${counted} · ${intervalLabel(name)}s: ${progress.newest} of ${NEWEST_ANSWERS}`
    : counted;
}

/** What comes after this drill, for `CourseNext`. */
function nextUp(scale: Scale, track: Sound, progress: StepProgress) {
  const complete = progress.step >= finalStep(scale);
  const adds = newestInterval(scale, progress.step + 1);
  const level = adds === null ? nextLevel(scale, track) : null;
  const next = drillsFor(track, progress.step)[
    nextDrill(progress, scale, track)
  ];
  return {
    round: !complete && next ? (roundName(next) ?? null) : null,
    step:
      adds === null
        ? null
        : { number: progress.step + 1, adds: intervalLabel(adds) },
    level: level && {
      number: levelOf(level.scale, level.track)?.number ?? null,
      name: levelName(level),
    },
  };
}

/**
 * The group's ladder as a bar (`CourseBar`), from where its progress is.
 */
function LadderBar({
  sound,
  scale,
  progress,
}: {
  scale: Scale;
  sound: Sound;
  progress: StepProgress;
}) {
  return (
    <CourseBar
      steps={lastStep(scale)}
      step={progress.step}
      drills={drillsFor(sound, progress.step).length}
      drillsAt={(step) => drillsFor(sound, step).length}
      drill={drillOf(progress, scale, sound)}
      fill={towardsMoveUp(progress, scale)}
      complete={progress.step >= finalStep(scale)}
    />
  );
}

/** What to listen for. There's no key, so no note is named in advance. */
function instructions(mode: DirectionMode, sound: Sound): string {
  if (sound === "harmonic") {
    return "Listen to two notes played together, and name the interval.";
  }
  switch (mode) {
    case "ascending":
      return "Listen to two notes, the second higher, and name the interval.";
    case "descending":
      return "Listen to two notes, the second lower, and name the interval.";
    case "both":
      return "Listen to two notes, going up or down, and name the interval.";
  }
}

const OCTAVE_LABELS: Record<Octave, string> = {
  2: "2 (low)",
  3: "3 (middle)",
  4: "4 (high)",
};

const DIRECTION_LABELS: Record<Way, string> = {
  ascending: "Ascending",
  descending: "Descending",
  harmonic: "Harmonic",
};

/** "3 of 4 (75%)", or a dash before the first answer. */
function tallyText({ answered, correct }: IntervalTally): string {
  if (!answered) return "–";
  return `${correct} of ${answered} (${accuracy(correct, answered)}%)`;
}

/**
 * The notes in the order they're played, with their octaves, and an arrow
 * for the direction: "C4 ↑ E4" going up, "E4 ↓ C4" going down, and
 * "C4 + E4" together, lower first.
 */
function notesText(question: IntervalQuestion): string {
  const joiner = {
    ascending: " ↑ ",
    descending: " ↓ ",
    harmonic: " + ",
  }[question.direction];
  return questionEvents(question)
    .map((event) => displayNote(event.note))
    .join(joiner);
}

/**
 * What the "Playing" line says: the interval and its notes, or for the
 * interval asked just "the one asked", as the feedback already shows its
 * notes. A wrong answer is marked as your choice.
 */
function playingText(
  playing: IntervalQuestion,
  question: IntervalQuestion,
  chosen: IntervalName,
): string {
  const label = intervalLabel(playing.interval);
  if (playing.interval === question.interval) return `${label}, the one asked`;
  const yours = playing.interval === chosen ? ", your choice" : "";
  return `${label} (${notesText(playing)})${yours}`;
}

/** The groups behind "More ▾": all but major and minor, chromatic first. */
const MORE_SCALES = SCALES.filter((s) => s !== "major" && s !== "minor");

/**
 * "Major" or, with only some chosen, "Major (P4 P5)"; with more than four,
 * "Major (5 of 7)", to keep the line short.
 */
function scaleSummary(scale: Scale, chosen: QuizState["chosen"]): string {
  const label = SCALE_INFO[scale].label;
  if (!chosen) return label;
  const intervals = askedIntervals(scale, chosen);
  if (intervals.length <= 4) {
    return `${label} (${intervals.map((i) => i.short).join(" ")})`;
  }
  const extra = NINTHS.filter((i) => intervals.includes(i));
  const count = intervals.length - extra.length;
  const of = SCALE_INTERVALS[scale].length;
  const subset = count === of ? "" : ` (${count} of ${of})`;
  return label + subset + extra.map((i) => ` + ${i.short}`).join("");
}

/**
 * The Intervals control: Major and Minor as segments, and a menu segment
 * for the other groups, reading "More ▾" until one is chosen. Major and
 * Minor are radio buttons; the menu is a select labelled "More scales". With
 * nothing chosen in it, its value is the empty placeholder, so picking any
 * group, Chromatic included, always counts as a change.
 *
 * Under it, the group's intervals as chips, to practise only some of them:
 * checkboxes, labelled with the short names to fit a phone, and named in
 * full for screen readers. The last two on can't be turned off.
 */
function ScaleControl({
  value,
  chosen,
  showNinths,
  onChange,
  onToggle,
  onAll,
  disabled,
}: {
  value: Scale;
  chosen: QuizState["chosen"];
  showNinths: boolean;
  onChange: (scale: Scale) => void;
  onToggle: (interval: IntervalName) => void;
  onAll: () => void;
  disabled: boolean;
}) {
  const more = value !== "major" && value !== "minor";
  const on = askedIntervals(value, chosen);
  const lastOnes = on.length <= MIN_CHOSEN;

  function chip(interval: Interval) {
    const checked = on.includes(interval);
    return (
      <label key={interval.name} className="chip">
        <input
          type="checkbox"
          aria-label={interval.label}
          checked={checked}
          disabled={checked && lastOnes}
          onChange={() => onToggle(interval.name)}
        />
        {interval.short}
      </label>
    );
  }

  return (
    <fieldset className="segmented scale-control" disabled={disabled}>
      <legend>Intervals</legend>
      <div className="segments">
        {(["major", "minor"] as const).map((scale) => (
          <label key={scale}>
            <input
              type="radio"
              name="scale"
              value={scale}
              checked={value === scale}
              onChange={() => onChange(scale)}
            />
            {SCALE_INFO[scale].label}
          </label>
        ))}
        <label className={more ? "segment-menu chosen" : "segment-menu"}>
          <select
            aria-label="More scales"
            value={more ? value : ""}
            onChange={(event) => {
              const chosen = MORE_SCALES.find((s) => s === event.target.value);
              if (chosen) onChange(chosen);
            }}
          >
            <option value="" disabled hidden>
              More
            </option>
            {MORE_SCALES.map((scale) => (
              <option key={scale} value={scale}>
                {SCALE_INFO[scale].label}
              </option>
            ))}
          </select>
          <span className="segment-arrow" aria-hidden="true">
            ▾
          </span>
        </label>
      </div>
      <div className="interval-chips" role="group" aria-label="Practise">
        <span className="chips-label" aria-hidden="true">
          Practise
        </span>
        {SCALE_INTERVALS[value].map(chip)}
        {!wholeScaleChosen(value, chosen) && (
          <button type="button" className="chips-all" onClick={onAll}>
            All
          </button>
        )}
      </div>
      {showNinths && (
        <div className="interval-chips" role="group" aria-label="9ths">
          <span className="chips-label">9ths (an octave plus a 2nd)</span>
          {NINTHS.map(chip)}
        </div>
      )}
    </fieldset>
  );
}

/** A key lit with its note's name, without the octave: "E♭". */
function litKey({ note, midi }: KeyNote): LitKey {
  return { midi, label: displayNote(Note.pitchClass(note)) };
}

/** Cancels the timers and empties the list. */
function clearTimers(timers: { current: number[] }) {
  for (const timer of timers.current) window.clearTimeout(timer);
  timers.current = [];
}

type PreviewTap = { time: number; x: number; y: number };

export function IntervalQuiz() {
  // Carries on from the last visit's settings and stats on this device, or
  // starts afresh. A first visit, with nothing saved at all, starts in
  // progressive practice: two intervals, more as they're learned (#122). A
  // broken or foreign save starts afresh in free practice, as before. The
  // app picks the first root; the core's own default is middle C.
  const [quiz, setQuiz] = useState<QuizState>(() => {
    const saved = fromSaved(loadSaved(), Math.random, randomKey());
    if (saved) return saved;
    const fresh = startQuiz(Math.random, "ascending", randomKey());
    return hasSaved() ? fresh : setProgressive(fresh, true);
  });
  // Remembered after every change: an answer, a setting, a reset.
  useEffect(() => save(toSaved(quiz)), [quiz]);
  // "Reset stats" asks first, so one stray tap can't lose them.
  const [confirmingReset, setConfirmingReset] = useState(false);
  // Answers stay disabled until the current question has been heard.
  const [heard, setHeard] = useState(false);
  // A preview belongs to this visit and to one unanswered question.
  const [preview, setPreview] = useState<{
    lesson: HarmonicPreview;
    rest: IntervalQuestion;
    opener?: PreviewTap;
  } | null>(null);
  // An example can be replayed and explored without touching the scored question.
  const [example, setExample] = useState<IntervalQuestion | null>(null);
  const [labels, setLabels] = useState(() =>
    readLabelMode(loadPreference(LABELS)),
  );
  const [openingPlayed, setOpeningPlayed] = useState(false);
  const [caption, setCaption] = useState<string | null>(null);
  // The instructions last played with: they go once a question is heard,
  // until they say something new, as when the direction changes.
  const [followed, setFollowed] = useState<string | null>(null);
  const [status, setStatus] = useState<PianoStatus>("idle");
  // What's sounding now, or null. The settings wait while something sounds.
  // Play, Replay, Next and the answers don't: the piano stops one playback
  // before it starts the next, so they never layer.
  const [playing, setPlaying] = useState<IntervalQuestion | null>(null);
  // A key played on the keyboard after an answer, while it sounds (#31).
  const [tapped, setTapped] = useState<KeyNote | null>(null);
  const busy = playing !== null || tapped !== null;
  // Counts playbacks, so one that waited for the piano can tell whether a
  // newer one started meanwhile (#31).
  const playbacks = useRef(0);
  // When the "Playing" line changes: to the next interval of a comparison,
  // and to nothing at the end.
  const playingTimers = useRef<number[]>([]);
  // The keys lit while an answered question's notes play, or null for the
  // keys shown at rest (#22).
  const [shown, setShown] = useState<KeyNote[] | null>(null);
  // An older playback's cues can't light a key once a newer one starts,
  // even while the newer one waits for the piano (#169).
  const latestOnly = useRef(latestCues());
  // Folded until the learner opens them, so the question comes first; then
  // as they were left.
  const [settingsOpen, setSettingsOpen] = useState(
    () => loadPreference(SETTINGS_OPEN) === true,
  );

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
      clearTimers(playingTimers);
      // Errors loading the audio module show up on the next Play.
      void audioModule().then(
        ({ stopPiano }) => stopPiano(),
        () => undefined,
      );
    };
  }, []);

  /** All sounds share one piano. A newer request wins even if the first
   * one is still waiting for samples or fails after the learner skips it. */
  async function playAudio(
    events: NoteEvent[],
    cues: Cue[],
    onStart?: () => void,
  ) {
    const signal = left.current.signal;
    const id = ++playbacks.current;
    const stale = () => signal.aborted || id !== playbacks.current;
    clearTimers(playingTimers);
    const currentCues = latestOnly.current.latest(cues);
    if (status !== "ready") setStatus("loading");
    function ended() {
      setTapped(null);
      setPlaying(null);
      setShown(null);
      setCaption(null);
    }
    try {
      const { loadPiano } = await audioModule();
      const piano = await loadPiano();
      if (stale()) return;
      piano.play(events, currentCues);
      setStatus("ready");
      onStart?.();
      const end = Math.max(
        ...events.map((event) => event.time + event.duration),
      );
      // Also clear the lights if the last audio cue was dropped in a background tab.
      playingTimers.current.push(window.setTimeout(ended, end * 1000));
    } catch {
      if (stale()) return;
      setStatus("error");
      ended();
    }
  }

  /** Only a scored question unlocks the answers. Feedback can reveal
   * the notes because an answer has already been recorded. */
  function play(
    questions: readonly IntervalQuestion[],
    playback: Playback = "interval",
    reveal = false,
  ) {
    const { events, parts } = sequenceEvents(questions, undefined, playback);
    const steps = reveal && playback === "interval" ? keySteps(parts) : [];
    setTapped(null);
    setCaption(null);
    setShown(null);
    setPlaying(questions[0] ?? null);
    void playAudio(
      events,
      steps.map(({ time, notes }) => ({
        time,
        run: () => setShown(notes),
      })),
      () => {
        if (!reveal) {
          setHeard(true);
          setFollowed(instructions(mode, sound));
        }
        for (const part of parts.slice(1)) {
          playingTimers.current.push(
            window.setTimeout(
              () => setPlaying(part.question),
              part.start * 1000,
            ),
          );
        }
      },
    );
  }

  function demonstrate({ events, steps }: Demonstration, onStart?: () => void) {
    setTapped(null);
    setCaption(null);
    setShown([]);
    setPlaying(steps[0]!.question);
    void playAudio(
      events,
      steps.map(({ time, notes, question, caption }) => ({
        time,
        run: () => {
          setPlaying(question);
          setShown(notes);
          setCaption(caption);
        },
      })),
      onStart,
    );
  }

  function showPreview(
    lesson: HarmonicPreview,
    { card, opener }: { card?: IntervalQuestion; opener?: PreviewTap } = {},
  ) {
    setPreview({ lesson, rest: card ?? lesson.examples[1], opener });
    demonstrate(previewNotes(lesson, card), () => {
      if (lesson.opening && quiz.scale === "major") setOpeningPlayed(true);
    });
  }

  // A fixed demonstration register never depends on the hidden question.
  function sample(interval: IntervalName) {
    return intervalQuestion(
      "C4",
      interval,
      quiz.mode === "descending" ? "descending" : "ascending",
      true,
    );
  }
  function tryExample(interval: IntervalName) {
    const pair = sample(interval);
    setExample(pair);
    play([pair], "interval", true);
  }

  function playKey(midi: number) {
    const key = { note: keyNoteName(midi), midi };
    setPlaying(null);
    setCaption(null);
    setTapped(key);
    setShown([key]);
    void playAudio([keyEvent(key.note)], []);
  }

  /** A settings change or a manual step can keep the same question.
   * In either case leave the previous step's demonstration behind. */
  function applySettings(state: QuizState) {
    setGoals(false);
    setPreview(null);
    setExample(null);
    if (state.question !== quiz.question) setHeard(false);
    setQuiz(state);
  }

  /**
   * After an answer: plays another interval from the same note, in the
   * same direction, to compare with the one asked.
   */
  function hear(interval: IntervalName) {
    play(
      [intervalQuestion(question.root, interval, question.direction, true)],
      "interval",
      true,
    );
  }

  /**
   * After a wrong answer: plays the interval chosen, then the one asked,
   * both from the same note.
   */
  function compare(chosen: IntervalName) {
    play(comparison(question, chosen), "interval", true);
  }

  /**
   * Answers the question. A right answer plays the note the interval lands
   * on, as a short reply that ties the sound to its name.
   */
  function answer(interval: IntervalName) {
    const state = answerQuestion(quiz, interval);
    setQuiz(state);
    if (state.lastResult?.correct) play([question], "landing", true);
  }

  function next() {
    const state = nextQuestion(quiz);
    setQuiz(state);
    setHeard(false);
    // A group change can resume a saved drill. Introduce the interval
    // only at the start of a step earned by answering.
    const at = currentProgress(state);
    const fresh =
      drillOf(at, state.scale, state.sound) === 0 &&
      at.points === 0 &&
      at.newest === 0;
    const lesson =
      quiz.introduced || (quiz.courseNext && fresh) ? previewFor(state) : null;
    if (lesson) showPreview(lesson);
    else play([state.question]);
  }

  /** Play, then Replay: the notes show on the keyboard once answered. */
  function replay(event?: MouseEvent<HTMLButtonElement>) {
    if (preview) {
      // Start questions replaces Play at the same spot. Respect separate
      // mouse clicks, but guard double-clicks and taps (some browsers
      // report both taps as single clicks). Keyboard activation is immediate.
      const from = preview.opener;
      if (
        from &&
        event?.detail &&
        (event.detail > 1 ||
          !("pointerType" in event.nativeEvent) ||
          event.nativeEvent.pointerType !== "mouse") &&
        event.timeStamp - from.time < 500 &&
        Math.hypot(event.clientX - from.x, event.clientY - from.y) < 24
      )
        return;
      setPreview(null);
      // A deliberate skip counts even if loading the question fails.
      if (openOnPlay) setOpeningPlayed(true);
    } else if (lesson && openOnPlay) {
      const opener = event?.detail
        ? { time: event.timeStamp, x: event.clientX, y: event.clientY }
        : undefined;
      showPreview(lesson, { opener });
      return;
    }
    setExample(null);
    play([quiz.question], "interval", quiz.lastResult !== null);
  }

  const { sound, mode, key, scale, chosen, rotation, autoChange } = quiz;
  const asking = askedIntervals(scale, chosen);
  const namesOnly = asking.length > 2;
  const { question, tally, lastResult } = quiz;
  const guidedHarmonic = quiz.progressive && sound === "harmonic";
  const canSplit = guidedHarmonic && lastResult && !lastResult.correct;
  const lesson = !heard && !lastResult ? previewFor(quiz) : null;
  const openOnPlay = lesson && !openingPlayed && firstHarmonicLesson(quiz);

  // Scored pitches are only revealed after grading. An example supplies
  // its own pitches for the keyboard, key names and single-note playback.
  const openingPair =
    asking.length === 2 && asking[0]?.name === "5P" && asking[1]?.name === "8P";
  const introduction =
    sound === "melodic" &&
    !heard &&
    !lastResult &&
    (example || (openingPair && quiz.progressive && !playing && sample("5P")));

  // Bring the cards and listening tools into view together on short
  // screens. Do this at the start of a preview or question, never on answer.
  const stage = useRef<HTMLDivElement>(null);
  const previewing = preview !== null;
  useLayoutEffect(() => {
    if (!guidedHarmonic || (!previewing && !heard)) return;
    const area = stage.current;
    if (area) {
      area.scrollIntoView({
        block: area.offsetHeight > window.innerHeight ? "start" : "nearest",
      });
    }
  }, [guidedHarmonic, previewing, heard, question]);

  // Keyboard shortcuts (shortcuts.ts), with the same rules as the buttons.
  // Space and Enter go to the next question, but still press a button
  // reached with Tab, as usual; a button that's focused only because it was
  // clicked doesn't count.
  const tabbed = useRef(false);
  // The example opener disappears. Keep keyboard activation on the
  // example so a second Enter replays it instead of starting the quiz.
  const exploring = example !== null;
  useLayoutEffect(() => {
    if (exploring && tabbed.current) {
      stage.current
        ?.querySelector<HTMLButtonElement>(
          '.answers button[aria-pressed="true"]',
        )
        ?.focus();
    }
  }, [exploring]);
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === "Tab") tabbed.current = true;
    if (
      event.defaultPrevented ||
      document.querySelector(
        ".label-options[open], #interval-menu:popover-open",
      )
    )
      return;
    const target = event.target instanceof Element ? event.target : null;
    // In the settings, keys keep their usual jobs: in a menu, typing picks
    // an option.
    if (
      target?.closest(
        ".settings, dialog, input, select, textarea, #practice-progress",
      )
    )
      return;
    if (
      target?.closest(
        ".practice-gear, .try-example, .progress-toggle, .interval-readout",
      ) &&
      (event.key === " " || event.key === "Enter")
    ) {
      tabbed.current = true;
      return;
    }
    const shortcut = shortcutFor(event);
    if (!shortcut) return;
    if (
      shortcut.kind === "next" &&
      tabbed.current &&
      target?.closest("button, a")
    ) {
      return;
    }
    switch (shortcut.kind) {
      case "interval": {
        const { interval } = shortcut;
        // As the answers: only once the question has been heard, and only
        // the intervals on offer.
        if (!asking.some(({ name }) => name === interval)) return;
        if (introduction) {
          tryExample(interval);
          break;
        }
        if (!heard) return;
        if (lastResult) hear(interval);
        else answer(interval);
        break;
      }
      case "play":
        replay();
        break;
      case "next":
        // Before an answer there's no next question; the key still does
        // nothing else, such as pressing the button last clicked.
        if (introduction) replay();
        else if (lastResult) next();
        break;
      case "split":
        if (!canSplit) return;
        demonstrate(splitNotes(question));
        break;
      case "compare":
        if (!lastResult || lastResult.correct) return;
        compare(lastResult.chosen);
        break;
    }
    // Space would also scroll the page, and both would press a clicked
    // button.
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
  // The stats show a column for each way of playing that's being practised
  // or has answers. Melodic practice keeps both directions, as before;
  // harmonic practice adds its own and drops unanswered melodic ones.
  const columns = WAYS.filter(
    (way) =>
      (way === "harmonic" ? sound === "harmonic" : sound === "melodic") ||
      ALL_INTERVALS.some(({ name }) => tally[way][name].answered),
  );
  // A new root isn't named: that would give away part of the answer. When
  // it changes with every question, it isn't announced at all. A new octave
  // isn't announced either: it's easy to hear, and the settings summary
  // shows it.
  const newRoot =
    (autoChange === "root" || autoChange === "both") && rotation.root !== 1
      ? "New root."
      : null;
  // The stats show the current group's intervals, including any turned off,
  // and any other interval answered earlier.
  const statsRows = ALL_INTERVALS.filter(
    (interval) =>
      SCALE_INTERVALS[scale].includes(interval) ||
      asking.includes(interval) ||
      WAYS.some((direction) => tally[direction][interval.name].answered),
  );
  const total = totals(tally);
  const progress = currentProgress(quiz);
  const level = levelOf(scale, sound);
  // The arrow in the notes gives the direction, so it isn't spelled out.
  const asked = intervalLabel(question.interval);
  const notes = notesText(question);
  const from = displayNote(question.root);
  const displayed =
    introduction || (preview ? (playing ?? preview.rest) : question);
  const questionNotes: KeyNote[] = questionEvents(displayed);
  const rootKey = Math.min(...questionNotes.map(({ midi }) => midi));
  const litKeys = (shown ?? questionNotes).map(litKey);
  // A key's note, for playing it and naming it: as the keys lit show it,
  // or the question's notes, or else as the root's major key spells it
  // (#31).
  const rootScale = majorScaleOf(displayed.root);
  function keyNoteName(midi: number): string {
    const shownNote = [...(shown ?? []), ...questionNotes].find(
      (note) => note.midi === midi,
    );
    return (
      shownNote?.note ??
      (midi === missedKey && missedPitch
        ? missedPitch
        : spellKey(midi, rootScale))
    );
  }

  const targetKey = Math.max(...questionNotes.map((note) => note.midi));
  const missedPitch =
    lastResult && !lastResult.correct
      ? intervalQuestion(
          question.root,
          lastResult.chosen,
          question.direction,
          true,
        ).top
      : null;
  const missedKey = missedPitch ? Note.midi(missedPitch) : null;

  function guide(midi: number): KeyGuide | undefined {
    const role =
      midi === rootKey
        ? "reference"
        : midi === targetKey && lastResult
          ? "target"
          : midi === missedKey
            ? "mistake"
            : undefined;
    const sounding =
      tapped?.midi === midi ||
      !!(
        playing &&
        shown &&
        (playing.direction === "harmonic"
          ? shown.some((note) => note.midi === midi)
          : shown.at(-1)?.midi === midi)
      );
    if (
      midi < rootKey ||
      (!role &&
        !(openingPair && [7, 12].includes(midi - rootKey)) &&
        midi !== targetKey &&
        !litKeys.some((key) => key.midi === midi))
    )
      return undefined;
    return {
      ...intervalNote(
        midi - rootKey,
        labels,
        displayed.root,
        keyNoteName(midi),
      ),
      role,
      sounding,
    };
  }

  const visible = Boolean(preview || introduction || lastResult);
  const audition = playing ?? displayed;
  const direction =
    sound === "harmonic" ? "Harmonic" : mode === "both" ? "Both ways" : mode;
  const listen = () => {
    if (preview) showPreview(preview.lesson, { card: audition });
    else if (introduction) tryExample(displayed.interval);
    else hear(audition.interval);
  };
  function exampleHint() {
    const root = intervalNote(0, labels, displayed.root, displayed.root);
    const syllable = [root.name, root.number].filter(Boolean).join(" ");
    const subject = openingPair ? "Both intervals" : "Intervals";
    const verb = displayed.direction === "descending" ? "end" : "start";
    return `${subject} ${verb} on ${syllable} (${displayNote(displayed.root)}).`;
  }
  const feedback =
    question.interval === "8P"
      ? "an octave"
      : question.interval === "5P"
        ? "a fifth"
        : "a " + asked.toLowerCase();
  const heading = openingPair ? "Fifth or octave?" : "Which interval?";
  const setup = useRef<HTMLDetailsElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [goals, setGoals] = useState(false);
  const pointsButton = useRef<HTMLButtonElement>(null);
  const coursePanel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!goals) return;
    coursePanel.current?.focus({ preventScroll: true });
    const dismiss = (e: PointerEvent) => {
      if (
        e.target instanceof Node &&
        !coursePanel.current?.contains(e.target) &&
        !pointsButton.current?.contains(e.target)
      )
        setGoals(false);
    };
    const close = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setGoals(false);
        pointsButton.current?.focus();
      }
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", close);
    };
  }, [goals]);
  // What just changed, for `ResultSlot`.
  const news = [
    newRoot,
    quiz.enteredLevel && arrivalText(quiz.enteredLevel, quiz),
    quiz.introduced && `New: ${intervalLabel(quiz.introduced)}`,
    quiz.reached === null
      ? null
      : quiz.reached === "complete"
        ? completedText({ scale, track: sound }, quiz.courseNext)
        : `New: ${drillNews(rotationAt(scale, progress, sound))}`,
  ];

  const prompt = instructions(mode, sound);
  const showPrompt = !visible && followed !== prompt;
  const hasNews = news.some(Boolean);

  return (
    <section
      aria-labelledby="intervals-heading"
      className={guidedHarmonic ? "quiz-page harmonic-course" : "quiz-page"}
    >
      <button
        className="practice-gear"
        type="button"
        aria-label="Settings"
        popoverTarget="interval-menu"
      >
        <Gear />
      </button>
      <div id="interval-menu" ref={menu} popover="auto">
        <div>
          <strong>Settings</strong>
          <button
            type="button"
            popoverTarget="interval-menu"
            popoverTargetAction="hide"
            aria-label="Close settings"
          >
            ×
          </button>
        </div>
        <LabelSettings
          mode={labels}
          change={(mode) => {
            setLabels(mode);
            savePreference(LABELS, mode);
          }}
        />

        <button
          type="button"
          onClick={() => {
            menu.current?.hidePopover();
            if (setup.current) {
              setup.current.open = true;
              setup.current
                .querySelector("summary")
                ?.focus({ preventScroll: true });
              setup.current.scrollIntoView({ block: "start" });
            }
          }}
        >
          Practice settings <span>›</span>
        </button>
      </div>
      <details
        ref={setup}
        className="settings"
        open={settingsOpen}
        onToggle={(event) => {
          const open = event.currentTarget.open;
          setSettingsOpen(open);
          savePreference(SETTINGS_OPEN, open);
        }}
      >
        <summary
          onClick={() => {
            if (setup.current?.open) window.scrollTo(0, 0);
          }}
        >
          Settings{" "}
          <span className="settings-summary">
            {scaleSummary(scale, chosen)} · octave {key.octave} ·{" "}
            {sound === "harmonic" ? "harmonic" : MODE_SUMMARY[mode]}
          </span>
        </summary>
        <Segmented
          legend="Practice"
          name="practice"
          options={PRACTICE_OPTIONS}
          value={quiz.progressive ? "progressive" : "free"}
          onChange={(value) =>
            applySettings(setProgressive(quiz, value === "progressive"))
          }
          disabled={busy}
          hint={
            quiz.progressive
              ? sound === "melodic"
                ? `Practise up, down, then both in the middle octave. Finish with both directions across all octaves. From step 2, practise low and high separately before that final round. Earn ${RIGHT_POINTS} for each right answer, minus ${WRONG_POINTS} for each wrong one. Each round needs ${TO_MOVE_UP} points and ${NEWEST_ANSWERS} right on the new interval.`
                : `Starts with two of the group's intervals and adds the next as you earn points: ${RIGHT_POINTS} for each right answer, minus ${WRONG_POINTS} for each wrong one, ${TO_MOVE_UP} to move on. Each step goes through the middle, low and high octaves, then all of them, with the new interval needing ${NEWEST_ANSWERS} right in each.`
              : undefined
          }
        />

        <Segmented
          legend="Sound"
          name="sound"
          options={SOUND_OPTIONS}
          value={sound}
          onChange={(value) => applySettings(changeSound(quiz, value))}
          disabled={busy}
        />

        {/* Notes played together don't go up or down. */}
        {sound === "melodic" && (
          <Segmented
            legend="Direction"
            name="direction"
            options={MODES}
            value={mode}
            hint={
              quiz.progressive
                ? "Choosing a different direction switches to Free practice."
                : undefined
            }
            onChange={(value) => applySettings(changeMode(quiz, value))}
            disabled={busy}
          />
        )}

        <ScaleControl
          value={scale}
          chosen={chosen}
          showNinths={!quiz.progressive && sound === "melodic"}
          onChange={(value) => applySettings(changeScale(quiz, value))}
          onToggle={(name) => applySettings(toggleInterval(quiz, name))}
          onAll={() =>
            applySettings(
              changeIntervals(quiz, wholeScale(quiz.scale, quiz.chosen)),
            )
          }
          disabled={busy}
        />

        {/* Side by side where they fit, one under the other on a phone. */}
        <div className="settings-row">
          {/* When the octave changes by itself, the app picks it, as it
              does the root; the summary line still shows which one. */}
          {rotation.octave === "manual" && (
            <fieldset className="key-picker" disabled={busy}>
              <legend>Range</legend>
              <label>
                Octave
                <select
                  value={key.octave}
                  onChange={(event) => {
                    const octave = OCTAVES.find(
                      (o) => o === Number(event.target.value),
                    );
                    if (octave) applySettings(changeOctave(quiz, octave));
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
          )}

          <fieldset className="key-picker" disabled={busy}>
            <legend>Change automatically</legend>
            {(["root", "octave"] as const).map((what) => (
              <label key={what}>
                {what === "root" ? "Root changes" : "Octave changes"}
                <select
                  value={String(rotation[what])}
                  onChange={(event) => {
                    const chosen = parseRotation(event.target.value);
                    if (chosen !== undefined) {
                      applySettings(changeRotation(quiz, { [what]: chosen }));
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
        </div>
      </details>

      <div
        ref={coursePanel}
        tabIndex={-1}
        onBlur={(event) => {
          if (
            goals &&
            event.relatedTarget &&
            !event.currentTarget.contains(event.relatedTarget) &&
            event.relatedTarget !== pointsButton.current
          )
            setGoals(false);
        }}
        id="practice-progress"
        className={goals ? "goals-open" : ""}
      >
        <Course
          progressive={quiz.progressive}
          onResume={() => applySettings(setProgressive(quiz, true))}
          disabled={busy}
        >
          <p
            className="level-line"
            role={sound === "melodic" ? "status" : undefined}
          >
            {level && `Level ${level.number} of ${level.of} · `}
            {levelName({ scale, track: sound })}
            {sound === "melodic" &&
              progress.step < finalStep(scale) &&
              ` ${mode === "both" ? "both ways" : mode}`}
          </p>
          <div className="step-line">
            <button
              type="button"
              className="step-button"
              aria-label="Step down"
              onClick={() => applySettings(stepBy(quiz, -1))}
              disabled={
                busy ||
                (placeOf(progress, scale, sound) <= 1 &&
                  !previousLevel(scale, sound))
              }
            >
              ‹
            </button>
            <p role="status">
              {preview
                ? `Step ${progress.step} of ${lastStep(scale)}`
                : stepText(scale, sound, progress)}
            </p>
            <button
              type="button"
              className="step-button"
              aria-label="Step up"
              onClick={() => applySettings(stepBy(quiz, 1))}
              disabled={
                busy ||
                (placeOf(progress, scale, sound) >= finalPlace(scale, sound) &&
                  !nextLevel(scale, sound))
              }
            >
              ›
            </button>
            <LadderBar scale={scale} sound={sound} progress={progress} />
          </div>
          <CourseNext {...nextUp(scale, sound, progress)} />
        </Course>
      </div>
      <div className="interval-stage" ref={stage}>
        <div className="practice-title">
          <div className="step-caption">
            <h2 id="intervals-heading" aria-label="Intervals">
              <ExerciseIcon exercise="intervals" />
            </h2>
            <span>
              {quiz.progressive ? "Step " + progress.step : "Free"} ·{" "}
              <span className="exercise-mode">{direction}</span>
            </span>
          </div>
          <button
            ref={pointsButton}
            type="button"
            className="progress-toggle"
            aria-expanded={goals}
            aria-controls="practice-progress"
            onClick={() => setGoals(!goals)}
          >
            {quiz.progressive
              ? progress.points + " / " + TO_MOVE_UP + " points"
              : total.correct + " / " + total.answered + " correct"}
            <svg
              width="16"
              height="16"
              viewBox="0 0 16 16"
              stroke="currentColor"
              fill="none"
              strokeWidth="2"
              aria-hidden="true"
            >
              <path d="M3 6l5 5 5-5" />
            </svg>
            <span>
              <i
                style={{
                  width:
                    (quiz.progressive
                      ? (100 * progress.points) / TO_MOVE_UP
                      : accuracy(total.correct, total.answered)) + "%",
                }}
              />
            </span>
          </button>
          <h3>{heading}</h3>
        </div>
        <div className="practice-display">
          <ListeningWave active={busy && !visible} />
          <div className="practice-feedback">
            <div
              className={visible ? "verdict-room" : "prompt-room"}
              data-spoken-only={!preview && !showPrompt && !hasNews}
            >
              {preview ? (
                <div className="result-slot preview-intro" role="status">
                  <strong>Unscored preview</strong>
                  <p>
                    {preview.lesson.opening
                      ? "Listen for the two notes in each interval."
                      : `Compare the two sounds. Listen for the ${intervalLabel(preview.lesson.examples[1].interval).toLowerCase()}.`}
                  </p>
                </div>
              ) : (
                <ResultSlot
                  correct={lastResult?.correct}
                  news={news}
                  levelChange={
                    quiz.reached === "complete" || !!quiz.enteredLevel
                  }
                  instructions={showPrompt ? prompt : null}
                >
                  {lastResult && (
                    <span className="visually-hidden">
                      {lastResult.correct
                        ? `Correct: ${asked} (${notes})`
                        : `Not quite: it was ${asked} (${notes}). You chose ${intervalLabel(lastResult.chosen)}.`}
                    </span>
                  )}
                </ResultSlot>
              )}
              {introduction && (
                <Verdict
                  description="Hear an example"
                  hint={exampleHint()}
                  listen={listen}
                />
              )}
              {lastResult && (
                <Verdict
                  correct={lastResult.correct}
                  description={
                    lastResult.correct ? "Correct!" : "It was " + feedback + "."
                  }
                  points={
                    quiz.progressive
                      ? lastResult.correct
                        ? RIGHT_POINTS
                        : -WRONG_POINTS
                      : undefined
                  }
                  hint={
                    sound === "harmonic" && !hasNews
                      ? "Both pitches sound together."
                      : undefined
                  }
                />
              )}
            </div>
            {!preview && status === "loading" && (
              <p role="status">Loading piano…</p>
            )}
            {status === "error" && (
              <p role="alert">
                Couldn't load the piano sounds. Check your connection and try
                again.
              </p>
            )}

            {lastResult && (
              // Describe how the listening buttons now work, including
              // the direction of playback, for screen readers.
              <p className="visually-hidden">
                Tap an interval to hear it{" "}
                {
                  {
                    ascending: "up from",
                    descending: "down to",
                    harmonic: "with",
                  }[question.direction]
                }{" "}
                {from}.
              </p>
            )}

            {visible && (
              <>
                <IntervalReadout
                  pair={audition}
                  labels={labels}
                  onListen={listen}
                  lit={shown?.map((note) => note.midi) ?? []}
                />
                <div className="interval-piano">
                  <div className="piano-rail">
                    {tapped
                      ? displayNote(tapped.note)
                      : preview
                        ? "Listen to the notes"
                        : "Tap one note"}
                  </div>
                  <Keyboard
                    guide={guide}
                    ninths={asking.some((i) => i.name.startsWith("9"))}
                    low={rootKey}
                    lit={litKeys}
                    marked={[rootKey]}
                    playable={
                      preview
                        ? undefined
                        : {
                            name: (midi) => displayNote(keyNoteName(midi)),
                            play: (midi) => void playKey(midi),
                            pressed: tapped?.midi ?? null,
                          }
                    }
                  />
                </div>
              </>
            )}
          </div>
        </div>
        <div className="practice-choices">
          <p
            role="status"
            className="now-playing"
            data-prompt={
              introduction
                ? "Try an example or start the quiz."
                : lastResult
                  ? namesOnly
                    ? "▶\uFE0E  Tap an interval to replay it, or play a key."
                    : "Replay an interval or tap a key."
                  : preview
                    ? "Tap an example to hear it again."
                    : !heard && sound === "melodic"
                      ? undefined
                      : "How far apart were the notes?"
            }
          >
            {preview
              ? status === "loading"
                ? "Loading piano…"
                : playing && caption
                  ? `${intervalLabel(playing.interval)} · ${caption}`
                  : !playing && "Tap an example to hear it again."
              : tapped
                ? `Playing: ${displayNote(tapped.note)}`
                : caption
                  ? `${asked} · ${caption}`
                  : playing &&
                    (example
                      ? `${intervalLabel(example.interval)} (${notesText(example)})`
                      : lastResult &&
                        `Playing: ${playingText(playing, question, lastResult.chosen)}`)}
          </p>
          {!visible && !heard && sound === "melodic" && !playing && (
            <button
              className="try-example"
              type="button"
              onClick={() => tryExample(asking[0]!.name)}
            >
              Hear an example
            </button>
          )}
          {preview ? (
            <div className="answers named" role="group" aria-label="Examples">
              {preview.lesson.examples.map((example) => (
                <button
                  key={example.interval}
                  type="button"
                  className={
                    playing?.interval === example.interval
                      ? "answer sounding"
                      : "answer"
                  }
                  data-symbol={
                    ALL_INTERVALS.find((i) => i.name === example.interval)
                      ?.short
                  }
                  onClick={() => showPreview(preview.lesson, { card: example })}
                >
                  <PlayIcon />
                  <span className="answer-label">
                    {intervalLabel(example.interval)}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div
              className={
                namesOnly ? "answers named interval-names" : "answers named"
              }
              role="group"
              aria-label={example ? "Examples" : "Answers"}
            >
              {asking.map(({ name, label, short }) => (
                <AnswerTile
                  key={name}
                  value={name}
                  symbol={namesOnly ? undefined : short}
                  showPlayIcon={!namesOnly}
                  shortcut={keyLabel(name)}
                  result={
                    lastResult && {
                      asked: question.interval,
                      chosen: lastResult.chosen,
                    }
                  }
                  sounding={playing?.interval === name}
                  example={
                    introduction ? displayed.interval === name : undefined
                  }
                  disabled={!heard && !introduction}
                  onPick={
                    introduction ? tryExample : lastResult ? hear : answer
                  }
                >
                  {label}
                </AnswerTile>
              ))}
            </div>
          )}
        </div>
        <ActionBar keyboard>
          <QuestionActions
            heard={heard}
            playLabel={
              example ? "Start quiz" : preview ? "Start questions" : "Play"
            }
            onPlay={replay}
            onCompare={
              lastResult && !lastResult.correct
                ? () => compare(lastResult.chosen)
                : undefined
            }
            onNext={lastResult ? next : undefined}
          >
            {lesson && (preview || !openOnPlay) && (
              <button
                type="button"
                className="tonal preview-button"
                onClick={() => showPreview(lesson)}
              >
                {preview ? "Replay preview" : "Preview"}
              </button>
            )}
            {canSplit && (
              <button
                type="button"
                className="tonal"
                data-key="S"
                aria-keyshortcuts="S"
                onClick={() => demonstrate(splitNotes(question))}
              >
                Split notes
              </button>
            )}
          </QuestionActions>
        </ActionBar>
      </div>

      <p className="sample-credit">
        Salamander Grand Piano · Alexander Holm ·{" "}
        <a href="https://creativecommons.org/licenses/by/3.0/">CC BY 3.0</a>
      </p>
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
          <p>Reset all your stats on this device? This can't be undone.</p>
          <button
            type="button"
            className="filled"
            onClick={() => {
              setQuiz(resetTally(quiz));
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
              <th scope="col">Interval</th>
              {columns.map((direction) => (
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
                {columns.map((direction) => (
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
