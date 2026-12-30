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
  SCALE_INFO,
  SCALES,
  intervalLabel,
  intervalQuestion,
  type DirectionMode,
  type IntervalName,
  type IntervalQuestion,
  type Sound,
} from "../core/intervals";
import {
  answerQuestion,
  askedIntervals,
  currentProgress,
  nextQuestion,
  randomKey,
  resetTally,
  startQuiz,
  setProgressive,
  type QuizState,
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
  firstExample,
  splitNotes,
  type Demonstration,
  type HarmonicPreview,
} from "../core/harmonic";
import { keyEvent, majorScaleOf, spellKey } from "../core/keys";
import { fromSaved, toSaved } from "../core/saved";
import {
  scored,
  stepNewest,
  NEWEST_ANSWERS,
  newestToMoveUp,
  TO_MOVE_UP,
  knownIntervals,
  ladder,
  levelOf,
  newIn,
  rotationAt,
  drillOf,
  finalStep,
  lastStep,
  type Level,
} from "../core/progress";
import { latestCues } from "../audio/cues";
import type { Cue } from "../audio/piano";
import { audioModule } from "./audioModule";
import { ResultSlot } from "./course";
import { ActionBar, AnswerTile, QuestionActions } from "./Exercise";
import { Keyboard, type KeyGuide, type LitKey } from "./Keyboard";
import { intervalNote, readLabelMode } from "./intervalLabels";
import { ExerciseIcon } from "./ExerciseIcons";
import {
  PracticeTools,
  IntervalReadout,
  ListeningWave,
  Verdict,
} from "./IntervalGuide";
import { followUpTap } from "./followUpTap";
import "./Intervals.css";
import "./IntervalChoices.css";
import { keyLabel, shortcutFor } from "./shortcuts";
import {
  hasSaved,
  loadPreference,
  loadSaved,
  save,
  savePreference,
} from "./storage";

import { IntervalCourse } from "./IntervalCourse";
import {
  stepText,
  drillNews,
  levelName,
  completeText,
} from "./intervalCourseText";
import { IntervalSettings } from "./IntervalSettings";
import { IntervalStats } from "./IntervalStats";
import { IntervalDialog, type Panel } from "./IntervalDialog";

const LABELS = "note-labels";
const LAST_COURSE = "intervals-last-course";

function lastCourse(): Level | undefined {
  const saved = loadPreference(LAST_COURSE);
  if (
    !saved ||
    typeof saved !== "object" ||
    !("scale" in saved) ||
    !("track" in saved)
  )
    return;
  const scale = SCALES.find((scale) => scale === saved.scale);
  if (scale && (saved.track === "melodic" || saved.track === "harmonic"))
    return { scale, track: saved.track };
}

/** Whether the piano's samples have loaded. */
type PianoStatus = "idle" | "loading" | "ready" | "error";

/** "F#" → "F♯", "Bb" → "B♭": note names as they're printed. */
function displayNote(name: string): string {
  return name.charAt(0) + name.slice(1).replace(/#/g, "♯").replace(/b/g, "♭");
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
  const progress = currentProgress(quiz);
  const complete = progress.step >= finalStep(quiz.scale);
  const [resume, setResume] = useState(lastCourse);
  const [earned, setEarned] = useState<number>();
  const [panel, setPanel] = useState<Panel | null>(null);
  function closePanel() {
    setPanel(null);
  }
  // Answers stay disabled until the current question has been heard.
  const [heard, setHeard] = useState(false);
  // A preview belongs to this visit and to one unanswered question.
  const [preview, setPreview] = useState<{
    lesson: HarmonicPreview;
    selected: IntervalQuestion;
    opener?: PreviewTap;
  } | null>(null);
  // An example can be replayed and explored without touching the scored question.
  const [example, setExample] = useState<IntervalQuestion | null>(null);
  const [labels, setLabels] = useState(() =>
    readLabelMode(loadPreference(LABELS)),
  );
  const [openingPlayed, setOpeningPlayed] = useState(false);
  // Switching playback replays the last card, even after its audio ends.
  const [card, setCard] = useState<{
    interval: IntervalName;
    mode: "split" | "together";
  } | null>(null);
  const [caption, setCaption] = useState<string | null>(null);
  // The instructions last played with: they go once a question is heard,
  // until they say something new, as when the direction changes.
  const [followed, setFollowed] = useState<string | null>(null);
  const [status, setStatus] = useState<PianoStatus>("idle");
  // What's sounding now, or null. Applying new settings stops playback.
  // Play, Replay, Next and the answers don't: the piano stops one playback
  // before it starts the next, so they never layer.
  const [playing, setPlaying] = useState<IntervalQuestion | null>(null);
  // A key played on the keyboard after an answer, while it sounds (#31).
  const [tapped, setTapped] = useState<KeyNote | null>(null);
  const busy = playing !== null || tapped !== null;
  // Counts playbacks, so one that waited for the piano can tell whether a
  // newer one started meanwhile (#31).
  const playbacks = useRef(0);
  const answeredAt = useRef<number | undefined>(undefined);
  // When the "Playing" line changes: to the next interval of a comparison,
  // and to nothing at the end.
  const playingTimers = useRef<number[]>([]);
  // The keys lit while an answered question's notes play, or null for the
  // keys shown at rest (#22).
  const [shown, setShown] = useState<KeyNote[] | null>(null);
  // An older playback's cues can't light a key once a newer one starts,
  // even while the newer one waits for the piano (#169).
  const latestOnly = useRef(latestCues());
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
    const selected = card ?? firstExample(lesson);
    setPreview({ lesson, selected, opener });
    demonstrate(splitNotes(selected, "example"), () => {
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
    closePanel();
    if (state === quiz) return;
    if (quiz.progressive && !state.progressive) {
      const place = { scale: quiz.scale, track: quiz.sound };
      setResume(place);
      savePreference(LAST_COURSE, place);
    }
    setEarned(undefined);
    if (busy || status === "loading") {
      playbacks.current++;
      latestOnly.current.latest([]);
      clearTimers(playingTimers);
      void audioModule().then(
        ({ stopPiano }) => stopPiano(),
        () => undefined,
      );
      if (status === "loading") setStatus("idle");
      setPlaying(null);
      setTapped(null);
      setShown(null);
    }
    setCaption(null);
    setPreview(null);
    setExample(null);
    if (state.question !== quiz.question) setHeard(false);
    setQuiz(state);
  }

  /**
   * After an answer: plays another interval from the same note, in the
   * same direction, to compare with the one asked.
   */
  function hear(interval: IntervalName, playback = card?.mode ?? "split") {
    const pair =
      interval === question.interval
        ? question
        : intervalQuestion(question.root, interval, question.direction, true);
    if (pair.direction === "harmonic") {
      setCard({ interval, mode: playback });
      if (playback === "split") {
        demonstrate(splitNotes(pair, "feedback"));
        return;
      }
    }
    play([pair], "interval", true);
  }

  /**
   * After a wrong answer: plays the interval chosen, then the one asked,
   * both from the same note.
   */
  function compare(chosen: IntervalName) {
    play(comparison(question, chosen), "interval", true);
  }

  /** Always resolve a harmonic answer with the interval that was asked,
   * even when the learner chose a different one. */
  function answer(interval: IntervalName, time?: number) {
    const state = answerQuestion(quiz, interval);
    if (!state.lastResult) return;
    answeredAt.current = time;
    // Compare with the capped score before promotion resets the counter.
    const delta =
      scored(progress.points, state.lastResult.correct) - progress.points;
    setEarned(quiz.progressive && !complete && delta ? delta : undefined);
    setQuiz(state);
    if (question.direction === "harmonic")
      hear(question.interval, state.lastResult.correct ? "together" : "split");
    else if (state.lastResult.correct) play([question], "landing", true);
  }

  function next(event?: MouseEvent<HTMLButtonElement>) {
    if (
      event &&
      !harmonic &&
      !lastResult?.correct &&
      followUpTap(event, answeredAt.current)
    )
      return;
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

  const { sound, mode, scale, chosen, rotation, autoChange } = quiz;
  const asking = askedIntervals(scale, chosen, sound);
  const namesOnly = asking.length > 2;
  const { question, lastResult } = quiz;
  const harmonic = sound === "harmonic";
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
    if (lastResult || (!previewing && !heard)) return;
    const area = stage.current;
    if (!area) return;
    if (harmonic) {
      area.scrollIntoView({
        block: area.offsetHeight > window.innerHeight ? "start" : "nearest",
      });
    } else if (
      asking.length >= 8 &&
      area.getBoundingClientRect().bottom > window.innerHeight
    ) {
      // A dense grid can extend under the sticky bar on short phones.
      area.scrollIntoView({ block: "end" });
    }
  }, [harmonic, previewing, heard, question, asking.length, lastResult]);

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
    if (event.defaultPrevented || panel) return;
    const target = event.target instanceof Element ? event.target : null;
    // In the settings, keys keep their usual jobs: in a menu, typing picks
    // an option.
    if (target?.closest("dialog, input, select, textarea")) return;
    if (
      target?.closest(".practice-gear, .try-example, .progress-toggle") &&
      (event.key === " " || event.key === "Enter")
    ) {
      tabbed.current = true;
      return;
    }
    // Next keeps focus as it becomes Replay or Start questions. Suppress
    // the browser's repeated clicks until the learner releases Enter.
    if (
      event.repeat &&
      event.key === "Enter" &&
      target?.closest(".action-bar button")
    ) {
      event.preventDefault();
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
        if (preview) {
          const card = preview.lesson.examples.find(
            (q) => q.interval === interval,
          );
          if (!card) return;
          showPreview(preview.lesson, { card });
          break;
        }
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
        if (!harmonic || !lastResult || !card) return;
        hear(card.interval, "split");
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
  // A new root isn't named: that would give away part of the answer. When
  // it changes with every question, it isn't announced at all. A new octave
  // isn't announced either: it's easy to hear, and the settings summary
  // shows it.
  const newRoot =
    (autoChange === "root" || autoChange === "both") && rotation.root !== 1
      ? "New root."
      : null;
  const focus = stepNewest(progress, scale);
  const remaining =
    focus &&
    progress.points === TO_MOVE_UP &&
    newestToMoveUp(progress, scale) > 0
      ? intervalLabel(focus) + " " + progress.newest + "/" + NEWEST_ANSWERS
      : null;
  const courseLabel = complete
    ? completeText({ scale, track: sound })
    : (remaining ?? progress.points + " of " + TO_MOVE_UP + " points");
  const level = levelOf(scale, sound);
  // The arrow in the notes gives the direction, so it isn't spelled out.
  const asked = intervalLabel(question.interval);
  const notes = notesText(question);
  const from = displayNote(question.root);
  const displayed = introduction || preview?.selected || question;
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
    const distance = midi - rootKey;
    // The first note stays lit as the second sounds. Keep both labels readable.
    const printed =
      role ||
      midi === targetKey ||
      (openingPair && distance === 7) ||
      litKeys.some((key) => key.midi === midi);
    // The spare upper Do is a quiet landmark.
    if (distance < 0 || (!printed && !(openingPair && distance === 12)))
      return undefined;
    const note = intervalNote(
      distance,
      labels,
      displayed.root,
      keyNoteName(midi),
    );
    return {
      ...note,
      degree: printed ? note.degree : undefined,
      role,
      sounding,
    };
  }

  const visible = Boolean(preview || introduction || lastResult);
  const audition = playing ?? displayed;
  const direction =
    sound === "harmonic" ? "Harmonic" : mode === "both" ? "Both ways" : mode;
  const feedback =
    question.interval === "8P"
      ? "an octave"
      : question.interval === "5P"
        ? "a fifth"
        : "a " + asked.toLowerCase();
  const heading = preview
    ? "Try both sounds"
    : openingPair
      ? "Fifth or octave?"
      : "Which interval?";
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

  const prompt = openOnPlay
    ? "Play an example first. Then start the quiz."
    : instructions(mode, sound);
  const showPrompt = !visible && followed !== prompt;
  const hasNews = news.some(Boolean);

  return (
    <section
      aria-labelledby="intervals-heading"
      className={harmonic ? "quiz-page harmonic-course" : "quiz-page"}
    >
      {panel && (
        <IntervalDialog panel={panel} onClose={closePanel}>
          {panel === "settings" ? (
            <IntervalSettings
              quiz={quiz}
              labels={labels}
              onApply={(state, mode) => {
                if (labels !== mode) {
                  setLabels(mode);
                  savePreference(LABELS, mode);
                }
                applySettings(state);
              }}
            />
          ) : panel === "stats" ? (
            <IntervalStats
              quiz={quiz}
              onReset={() => {
                setQuiz(resetTally(quiz));
              }}
              onClose={closePanel}
            />
          ) : (
            <IntervalCourse
              quiz={quiz}
              resume={resume}
              onApply={applySettings}
            />
          )}
        </IntervalDialog>
      )}
      {quiz.progressive && (
        <div className="visually-hidden">
          {" "}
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
            {" "}
            <p role="status">
              {preview
                ? `Step ${progress.step} of ${lastStep(scale)}`
                : stepText(scale, sound, progress)}
            </p>
          </div>
        </div>
      )}
      <PracticeTools open={setPanel} />
      <div className="interval-stage" ref={stage}>
        <div className="practice-title">
          <div className="step-caption">
            <h2 id="intervals-heading" aria-label="Intervals">
              <ExerciseIcon exercise="intervals" />
            </h2>
            <span>
              {!quiz.progressive
                ? "Free"
                : complete
                  ? "Complete"
                  : "Step " + progress.step}{" "}
              · <span className="exercise-mode">{direction}</span>
            </span>
          </div>
          <button
            type="button"
            className="progress-toggle"
            title="Your course"
            aria-label={
              quiz.progressive ? "Your course, " + courseLabel : "Resume course"
            }
            aria-haspopup="dialog"
            onClick={() => setPanel("course")}
          >
            {quiz.progressive
              ? complete
                ? SCALE_INFO[scale].label
                : (remaining ??
                  progress.points + " / " + TO_MOVE_UP + " points")
              : "Resume course"}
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
            {quiz.progressive && !complete && (
              <span>
                <i
                  style={{
                    width:
                      100 *
                        (remaining
                          ? progress.newest / NEWEST_ANSWERS
                          : progress.points / TO_MOVE_UP) +
                      "%",
                  }}
                />
              </span>
            )}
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
                  <strong>Example · Not scored</strong>
                  <p>Lower note, upper note, then both.</p>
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
                  listen={() => tryExample(displayed.interval)}
                />
              )}
              {lastResult && (
                <Verdict
                  correct={lastResult.correct}
                  description={
                    lastResult.correct ? "Correct!" : "It was " + feedback + "."
                  }
                  points={quiz.progressive ? earned : undefined}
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
                  lit={shown?.map((note) => note.midi) ?? []}
                />
                <div className="interval-piano printed-keys">
                  <div className="piano-rail">
                    {tapped
                      ? displayNote(tapped.note)
                      : preview
                        ? "Listen to the notes"
                        : lastResult
                          ? "Tap any key"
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
            className={
              harmonic && lastResult
                ? "now-playing announcement-only"
                : "now-playing"
            }
            data-prompt={
              introduction
                ? "Try an example or start the quiz."
                : lastResult
                  ? undefined
                  : preview
                    ? "Tap a card to hear that interval."
                    : heard
                      ? "How far apart were the notes?"
                      : undefined
            }
          >
            {preview
              ? status === "loading"
                ? "Loading piano…"
                : playing && caption
                  ? `${intervalLabel(playing.interval)} · ${caption}`
                  : !playing && "Tap a card to hear that interval."
              : tapped
                ? `Playing: ${displayNote(tapped.note)}`
                : playing && caption
                  ? `${intervalLabel(playing.interval)} · ${caption}`
                  : playing &&
                    (example
                      ? `${intervalLabel(example.interval)} (${notesText(example)})`
                      : lastResult &&
                        // A split interval waits for the first piano cue
                        // before announcing its lower note.
                        shown?.length !== 0 &&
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
            <div
              className="answers named harmonic-examples"
              role="group"
              aria-label="Examples"
            >
              {preview.lesson.examples.map((example) => (
                <AnswerTile
                  key={example.interval}
                  value={example.interval}
                  result={null}
                  shortcut={keyLabel(example.interval)}
                  example={preview.selected.interval === example.interval}
                  disabled={false}
                  onPick={() => showPreview(preview.lesson, { card: example })}
                >
                  {intervalLabel(example.interval)}
                </AnswerTile>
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
                  showPlayIcon={Boolean(lastResult || introduction)}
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
                    introduction
                      ? tryExample
                      : lastResult
                        ? hear
                        : (name) => answer(name, performance.now())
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
            onPlay={lastResult ? undefined : replay}
            onCompare={
              lastResult && !lastResult.correct
                ? () => compare(lastResult.chosen)
                : undefined
            }
            onNext={lastResult ? next : undefined}
          >
            {lesson && !preview && !openOnPlay && (
              <button
                type="button"
                className="tonal preview-button"
                onClick={() => showPreview(lesson)}
              >
                Hear an example
              </button>
            )}
            {lastResult?.correct && !harmonic && (
              <span className="listen-hint" aria-hidden="true">
                Tap an answer to hear it
              </span>
            )}
            {harmonic && lastResult && card && (
              <div
                className="card-playback"
                role="group"
                aria-label="Answer playback"
              >
                <button
                  type="button"
                  aria-pressed={card.mode === "split"}
                  aria-keyshortcuts="S"
                  aria-description="Play the lower note, the upper note, then both. Answer cards will play this way."
                  onClick={() => hear(card.interval, "split")}
                >
                  <svg viewBox="0 0 24 16" aria-hidden="true">
                    <circle cx="4" cy="12" r="3" />
                    <circle cx="12" cy="4" r="3" />
                    <circle cx="20" cy="12" r="3" />
                    <circle cx="20" cy="4" r="3" />
                  </svg>
                  Split
                </button>
                <button
                  type="button"
                  aria-pressed={card.mode === "together"}
                  aria-description="Play both notes at once. Answer cards will play this way."
                  onClick={() => hear(card.interval, "together")}
                >
                  <svg viewBox="0 0 8 16" aria-hidden="true">
                    <circle cx="4" cy="12" r="3" />
                    <circle cx="4" cy="4" r="3" />
                  </svg>
                  Together
                </button>
              </div>
            )}
          </QuestionActions>
        </ActionBar>
      </div>

      <p className="sample-credit">
        Salamander Grand Piano · Alexander Holm ·{" "}
        <a href="https://creativecommons.org/licenses/by/3.0/">CC BY 3.0</a>
      </p>
    </section>
  );
}
