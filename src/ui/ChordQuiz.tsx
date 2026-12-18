import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Note } from "tonal";
import {
  CHORD_DRILLS,
  CHORD_LEVELS,
  INTRODUCED_AFTER,
  chordPlaceOf,
  finalChordPlace,
  finalChordStep,
  lastChordStep,
  newestAt,
  newestStillNeeded,
  nextChordLevel,
  previousChordLevel,
  towardsMoveOn,
  type ChordLevel,
  type ChordStepProgress,
} from "../core/chordProgress";
import {
  answerChord,
  changeChordGroup,
  changeChordSettings,
  chordTotals,
  currentChordLevel,
  currentChordStep,
  fromSavedChords,
  nextChordQuestion,
  resetChordTally,
  setChordProgressive,
  startChordCourse,
  stepChordBy,
  toSavedChords,
  toggleChord,
  toggleInversion,
  MIN_CHORDS,
  type ChordQuizState,
  type ChordTally,
} from "../core/chordQuiz";
import {
  comparisonParts,
  endOf,
  eventsOf,
  introParts,
  keySteps,
  qualityParts,
  questionParts,
  rightAnswerParts,
  type ChordPart,
} from "../core/chordSchedule";
import {
  CHORD_GROUPS,
  CHORD_OCTAVES,
  GROUP_LABELS,
  GROUP_QUALITIES,
  INVERSIONS,
  INVERSION_LABELS,
  MORE_GROUPS,
  QUALITY_INFO,
  qualityIntervals,
  chordSymbol,
  differenceText,
  displayNote,
  displayNoteInOctave,
  lowestNote,
  midiOf,
  notesText,
  playedInversion,
  questionNotes,
  type ChordQuality,
  type ChordSound,
} from "../core/chords";
import {
  NEWEST_ANSWERS,
  RIGHT_POINTS,
  TO_MOVE_UP,
  WRONG_POINTS,
} from "../core/progress";
import { ROTATIONS, type Rotation } from "../core/quiz";
import type { KeyNote } from "../core/schedule";
import { accuracy } from "../core/stats";
import { latestCues } from "../audio/cues";
import { audioModule } from "./audioModule";
import { useScrollRoomForBar } from "./barRoom";
import { Course, CourseBar, CourseNext, News, Segmented } from "./course";
import { ExerciseIcon } from "./ExerciseIcons";
import { Keyboard, KeyboardRoom, type LitKey } from "./Keyboard";
import { PlayIcon } from "./PlayIcon";
import { chordShortcutFor } from "./shortcuts";
import {
  CHORDS_KEY,
  loadPreference,
  loadSaved,
  save,
  savePreference,
} from "./storage";

/**
 * Whether the settings were last left open, as a preference. Not under its
 * first name, "chords-settings-open": earlier versions opened the settings by
 * themselves on a wide screen and stored that there as the learner's choice.
 */
const SETTINGS_OPEN = "chords-settings-left-open";

type PianoStatus = "idle" | "loading" | "ready" | "error";

const PRACTICE_OPTIONS: { value: "free" | "progressive"; label: string }[] = [
  { value: "free", label: "Free" },
  { value: "progressive", label: "Progressive" },
];

/** Triads and Sevenths as segments; the other groups behind More ▾. */
const MAIN_GROUPS = CHORD_GROUPS.filter((g) => !MORE_GROUPS.includes(g));

const SOUND_OPTIONS: { value: ChordSound; label: string; detail: string }[] = [
  { value: "together", label: "Together", detail: "all at once" },
  { value: "broken", label: "Broken", detail: "one by one, then together" },
];

const OCTAVE_LABELS: Record<number, string> = {
  3: "3 (middle)",
  4: "4 (high)",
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

/** Each step's drills after the first, as the step line names them. */
const DRILL_NAMES = ["", "together", "inversions", "every octave"];
const DRILL_NEWS = [
  "",
  "together, a new root every question",
  "any inversion",
  "inversions and octaves change every question",
];

/** And as the next round (`CourseNext`). */
const NEXT_ROUNDS = ["", "notes together", "inversions", "every octave"];

/**
 * "Diminished", or on a level's first step both of its chords, the one
 * introduced and the one before it: "Major and Minor".
 */
function newText(introduced: ChordQuality, firstStep: boolean): string {
  const from = INTRODUCED_AFTER[introduced];
  const label = QUALITY_INFO[introduced].label;
  return firstStep && from ? `${QUALITY_INFO[from].label} and ${label}` : label;
}

function tallyText({ answered, correct }: ChordTally): string {
  if (!answered) return "–";
  return `${correct} of ${answered} (${accuracy(correct, answered)}%)`;
}

/**
 * Where the course is: "Step 2 of 3", with the drill after the first;
 * then the points and the new qualities' right answers, as on the other
 * pages.
 */
function stepText(level: ChordLevel, progress: ChordStepProgress): string {
  const last = lastChordStep(level);
  const { step, points } = progress;
  if (step >= finalChordStep(level)) return `${GROUP_LABELS[level]} complete`;
  const drill = DRILL_NAMES[progress.drill];
  const where = drill
    ? `Step ${step} of ${last} · ${drill}`
    : `Step ${step} of ${last}`;
  const counts = newestStillNeeded(progress, level).filter(
    ({ needed }) => needed > 0,
  );
  const started =
    points > 0 || Object.values(progress.newest).some((n) => (n ?? 0) > 0);
  if (!started) return `${where} · 0/${TO_MOVE_UP} points`;
  const counted = `${where} · ${points}/${TO_MOVE_UP} points`;
  return counts.length
    ? `${counted} · ${counts
        .map(
          ({ quality }) =>
            `${QUALITY_INFO[quality].label}: ${progress.newest[quality] ?? 0} of ${NEWEST_ANSWERS}`,
        )
        .join(" · ")}`
    : counted;
}

/** What comes after this drill, for `CourseNext`. */
function nextUp(level: ChordLevel, progress: ChordStepProgress) {
  const complete = progress.step >= finalChordStep(level);
  const [adds] = newestAt(level, progress.step + 1);
  const after = adds ? null : nextChordLevel(level);
  return {
    round: complete ? null : (NEXT_ROUNDS[progress.drill + 1] ?? null),
    step: adds
      ? { number: progress.step + 1, adds: QUALITY_INFO[adds].label }
      : null,
    level: after && {
      number: CHORD_LEVELS.indexOf(after) + 1,
      name: GROUP_LABELS[after],
    },
  };
}

/**
 * What the "Playing" line under the keyboard says (#23): the chord and its
 * notes in their octaves, or for the chord asked just "the one asked", as
 * the result and the line at rest already name its notes. A wrong answer
 * is marked as your choice.
 */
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

/**
 * How long after a playback's end its last cue may still run: Tone.js runs
 * one up to 0.25 s late, after the piano's own lead time.
 */
const CUE_GRACE = 0.4;

/** Cancels the timers and empties the list. */
function clearTimers(timers: { current: number[] }) {
  for (const timer of timers.current) window.clearTimeout(timer);
  timers.current = [];
}

/** A key lit with its note's name, without the octave: "E♭". */
function litKey({ note, midi }: KeyNote): LitKey {
  return { midi, label: displayNote(note) };
}

/**
 * The chords exercise (#161): a chord plays, from a root the app picks,
 * and you name its quality.
 */
export function ChordQuiz() {
  const [quiz, setQuiz] = useState<ChordQuizState>(
    () => fromSavedChords(loadSaved(CHORDS_KEY)) ?? startChordCourse(),
  );
  useEffect(() => save(toSavedChords(quiz), CHORDS_KEY), [quiz]);
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [heard, setHeard] = useState(false);
  // What to do is shown until the first question is heard.
  const [started, setStarted] = useState(false);
  const [status, setStatus] = useState<PianoStatus>("idle");
  const [busy, setBusy] = useState(false);
  // What the line under the answers says, as a new chord is introduced.
  const [introText, setIntroText] = useState("");
  // After an answer, the chord sounding, for the line under the keyboard,
  // or null (#23).
  const [sounding, setSounding] = useState<ChordPart | null>(null);
  // The keys lit while chords play after an answer, or null for the keys
  // shown at rest: the chord asked (#23).
  const [shown, setShown] = useState<KeyNote[] | null>(null);
  // An older playback's cues can't light a key once a newer one starts,
  // even while the newer one waits for the piano (#169).
  const latestOnly = useRef(latestCues());
  // When the line under the keyboard moves on to the next chord, and when
  // everything has ended.
  const timers = useRef<number[]>([]);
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
      clearTimers(timers);
      void audioModule().then(
        ({ stopPiano }) => stopPiano(),
        () => undefined,
      );
    };
  }, []);

  /**
   * Plays the chords. `markHeard` lets the answers in; `say` is what the
   * line under the answers says meanwhile, for an introduction. `reveal`
   * says whether the keyboard may light the keys and the line under it
   * name each chord: only once the question is answered (#23). The caller
   * says so, as it knows: `answer` and `next` change the quiz just before
   * playing, and this render's `lastResult` is the old one.
   */
  async function play(
    parts: readonly ChordPart[],
    { markHeard = true, say = "", reveal = false } = {},
  ) {
    // An earlier playback's timers mustn't change this one while it loads.
    clearTimers(timers);
    const events = eventsOf(parts);
    const end = endOf(events);
    const finished = () => {
      setBusy(false);
      setIntroText("");
      setSounding(null);
      setShown(null);
    };
    // On the audio clock, as the notes sound: the line under the keyboard
    // names each chord as it starts and the keys light with it, so the two
    // never show different chords (#23). Made now, not after the wait for
    // the piano: from here on, every earlier playback's cues do nothing.
    const cues = latestOnly.current.latest([
      ...(reveal
        ? [
            ...parts.map((part) => ({
              time: part.start,
              run: () => setSounding(part),
            })),
            ...keySteps(parts).map(({ time, notes }) => ({
              time,
              run: () => setShown(notes),
            })),
          ]
        : []),
      { time: end, run: finished },
    ]);
    // Dark until the first chord sounds, with nothing named.
    setShown(reveal ? [] : null);
    setSounding(null);
    if (status !== "ready") setStatus("loading");
    setBusy(true);
    setIntroText(say);
    try {
      const { loadPiano } = await audioModule();
      const piano = await loadPiano();
      if (left.current.signal.aborted) return;
      piano.play(events, cues);
      setStatus("ready");
      if (markHeard) {
        setHeard(true);
        setStarted(true);
      }
      // The end again, a little after the last cue's moment, in case it
      // never ran: Tone.js drops one that comes over 0.25 s late, as in a
      // background tab.
      clearTimers(timers);
      timers.current = [window.setTimeout(finished, (end + CUE_GRACE) * 1000)];
    } catch {
      setStatus("error");
      finished();
    }
  }

  const { question, settings, lastResult, tally } = quiz;
  const asked = question.quality;
  const level = currentChordLevel(quiz);
  const step = currentChordStep(quiz);

  // The introduction waiting to be heard before the first question of a
  // course or level: Play plays it first, then the question.
  const [introHeard, setIntroHeard] = useState<ChordQuality | null>(null);

  function playQuestion() {
    const waiting = quiz.introduced;
    if (waiting && level && !heard && !lastResult && introHeard !== waiting) {
      setIntroHeard(waiting);
      introduce(quiz, waiting);
      return;
    }
    // Replay lights the keys only once the question is answered.
    void play(questionParts(question), { reveal: lastResult !== null });
  }

  /** After an answer: a quality in the question's place and sound. */
  function hear(quality: ChordQuality) {
    void play(qualityParts(question, quality), { reveal: true });
  }

  /** Your choice, then the chord asked, each named under the keyboard. */
  function compare(chosen: ChordQuality) {
    void play(comparisonParts(question, chosen), { reveal: true });
  }

  /**
   * A right answer replies with the chord named; a wrong one plays nothing
   * by itself: Compare is there to hear it.
   */
  function answer(quality: ChordQuality) {
    setQuiz(answerChord(quiz, quality));
    if (quality === asked) {
      void play(rightAnswerParts(question), { reveal: true });
    }
  }

  /** A new quality's introduction: the one it's closest to, then it. */
  function introduce(state: ChordQuizState, added: ChordQuality) {
    const from = INTRODUCED_AFTER[added];
    if (!from) return;
    void play(introParts(state.question, from, added), {
      markHeard: false,
      say: `${QUALITY_INFO[from].label}, then ${QUALITY_INFO[added].label}: ${differenceText(from, added)}`,
    });
  }

  function next() {
    const state = nextChordQuestion(quiz);
    setQuiz(state);
    setHeard(false);
    if (state.introduced !== null && currentChordLevel(state)) {
      setIntroHeard(state.introduced);
      introduce(state, state.introduced);
      return;
    }
    void play(questionParts(state.question));
  }

  function update(state: ChordQuizState) {
    if (state.question !== quiz.question) setHeard(false);
    setQuiz(state);
  }

  // Keyboard shortcuts, with the same rules as the buttons.
  const tabbed = useRef(false);
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === "Tab") tabbed.current = true;
    if (event.defaultPrevented) return;
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest(".settings, input, select, textarea")) return;
    const shortcut = chordShortcutFor(event);
    if (!shortcut) return;
    if (
      shortcut.kind === "next" &&
      tabbed.current &&
      target?.closest("button, a")
    ) {
      return;
    }
    switch (shortcut.kind) {
      case "answer": {
        const quality = settings.chosen[shortcut.index];
        if (!heard || quality === undefined) return;
        if (lastResult) hear(quality);
        else answer(quality);
        break;
      }
      case "play":
        playQuestion();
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

  const more = MORE_GROUPS.includes(settings.group);
  // The 3rd inversion only where a four-note chord is asked.
  const sizes = Math.max(
    ...settings.chosen.map((q) => qualityIntervals(q).length),
  );
  const rootedOnly = settings.group === "sus";
  const askedNotes = questionNotes(question);
  const notes = notesText(askedNotes);
  const symbol = chordSymbol(question.root, asked);
  // The keyboard (#23), there only once answered: the chord asked by name,
  // in the inversion and octave played, with a dot on its root, which every
  // chord heard from it shares. As chords play, the notes sounding instead.
  // It starts on the lowest note of any chord that can be heard until Next,
  // so it never moves meanwhile.
  const restingKeys: KeyNote[] = askedNotes.map((note) => ({
    note,
    midi: midiOf(note),
  }));
  const rootKey = restingKeys.find(
    ({ note }) => Note.chroma(note) === Note.chroma(question.root),
  )?.midi;
  // The notes in their octaves and the inversion, which the keys alone
  // can't tell (#23): under the keyboard at rest, and for screen readers in
  // the result, as the keyboard is a picture.
  const inversion = INVERSIONS[playedInversion(asked, question.inversion)];
  const inOctaves = askedNotes.map(displayNoteInOctave).join(" ");
  const inversionText = INVERSION_LABELS[inversion ?? 0];
  const keysText = `On the piano: ${inOctaves}, ${inversionText.toLowerCase()}.`;
  const total = chordTotals(tally);
  const summary = [
    GROUP_LABELS[settings.group],
    settings.sound,
    settings.inversions.some((i) => i > 0) ? "inversions" : null,
    `octave ${settings.octaveRotation === "manual" ? settings.octave : "changes"}`,
  ]
    .filter(Boolean)
    .join(" · ");

  // What just changed, for `News`.
  const news =
    level && step
      ? [
          quiz.enteredLevel &&
            `Level 2 of 2: ${GROUP_LABELS[quiz.enteredLevel]}`,
          quiz.introduced &&
            `New: ${newText(quiz.introduced, step.step === 1)}`,
          quiz.reached === null
            ? null
            : quiz.reached === "complete"
              ? quiz.courseNext
                ? `Level up! ${GROUP_LABELS[level]} complete. Next: ${GROUP_LABELS[quiz.courseNext]}.`
                : `${GROUP_LABELS[level]} complete!`
              : `New: ${DRILL_NEWS[quiz.reached] ?? ""}`,
        ]
      : [];

  return (
    <section aria-labelledby="chords-heading" className="quiz-page chord-page">
      <h2 id="chords-heading">
        <ExerciseIcon exercise="chords" />
        Chords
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
          Settings <span className="settings-summary">{summary}</span>
        </summary>

        <Segmented
          legend="Practice"
          name="chord-practice"
          options={PRACTICE_OPTIONS}
          value={quiz.progressive ? "progressive" : "free"}
          onChange={(value) =>
            update(setChordProgressive(quiz, value === "progressive"))
          }
          disabled={busy}
          hint={
            quiz.progressive
              ? `Starts with major and minor and adds the next chord as you earn points: ${RIGHT_POINTS} for each right answer, minus ${WRONG_POINTS} for each wrong one, ${TO_MOVE_UP} to move on. Each step goes from broken chords to chords together, then inversions, then changing octaves, with each new chord needing ${NEWEST_ANSWERS} right in each. Levels: Triads, then Sevenths.`
              : undefined
          }
        />

        <fieldset className="segmented scale-control" disabled={busy}>
          <legend>Chords</legend>
          <div className="segments">
            {MAIN_GROUPS.map((group) => (
              <label key={group}>
                <input
                  type="radio"
                  name="chord-group"
                  value={group}
                  checked={settings.group === group}
                  onChange={() => update(changeChordGroup(quiz, group))}
                />
                {GROUP_LABELS[group]}
              </label>
            ))}
            <label className={more ? "segment-menu chosen" : "segment-menu"}>
              <select
                aria-label="More chords"
                value={more ? settings.group : ""}
                onChange={(event) => {
                  const chosen = MORE_GROUPS.find(
                    (g) => g === event.target.value,
                  );
                  if (chosen) update(changeChordGroup(quiz, chosen));
                }}
              >
                <option value="" disabled hidden>
                  More
                </option>
                {MORE_GROUPS.map((group) => (
                  <option key={group} value={group}>
                    {GROUP_LABELS[group]}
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
            {GROUP_QUALITIES[settings.group].map((quality) => {
              const checked = settings.chosen.includes(quality);
              return (
                <label key={quality} className="chip">
                  <input
                    type="checkbox"
                    aria-label={QUALITY_INFO[quality].label}
                    checked={checked}
                    disabled={checked && settings.chosen.length <= MIN_CHORDS}
                    onChange={() => update(toggleChord(quiz, quality))}
                  />
                  {QUALITY_INFO[quality].label}
                </label>
              );
            })}
          </div>
        </fieldset>

        <Segmented
          legend="Sound"
          name="chord-sound"
          options={SOUND_OPTIONS}
          value={settings.sound}
          onChange={(sound) => update(changeChordSettings(quiz, { sound }))}
          disabled={busy}
        />

        <fieldset className="segmented" disabled={busy}>
          <legend>Inversions</legend>
          <div className="interval-chips" role="group" aria-label="Inversions">
            {INVERSIONS.filter((i) => i < sizes).map((inversion) => {
              // Suspended chords: root position, fixed.
              const checked = rootedOnly
                ? inversion === 0
                : settings.inversions.includes(inversion);
              return (
                <label key={inversion} className="chip">
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={
                      rootedOnly || (checked && settings.inversions.length <= 1)
                    }
                    onChange={() => update(toggleInversion(quiz, inversion))}
                  />
                  {INVERSION_LABELS[inversion]}
                </label>
              );
            })}
          </div>
          <p className="segmented-hint">
            {rootedOnly
              ? "Suspended chords are always played in root position, with their root lowest: turned over, one is the other from another root."
              : "Root position: the chord's root is the lowest note. An inversion puts its 3rd, 5th or 7th lowest instead: the same chord, a different sound."}
          </p>
        </fieldset>

        <div className="settings-row">
          {settings.octaveRotation === "manual" && (
            <fieldset className="key-picker" disabled={busy}>
              <legend>Range</legend>
              <label>
                Octave
                <select
                  value={settings.octave}
                  onChange={(event) => {
                    const octave = CHORD_OCTAVES.find(
                      (o) => o === Number(event.target.value),
                    );
                    if (octave) update(changeChordSettings(quiz, { octave }));
                  }}
                >
                  {CHORD_OCTAVES.map((octave) => (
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
            {(["rootRotation", "octaveRotation"] as const).map((what) => (
              <label key={what}>
                {what === "rootRotation" ? "Root changes" : "Octave changes"}
                <select
                  value={String(settings[what])}
                  onChange={(event) => {
                    const chosen = parseRotation(event.target.value);
                    if (chosen !== undefined) {
                      update(changeChordSettings(quiz, { [what]: chosen }));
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

      <Course
        progressive={quiz.progressive}
        onResume={() => update(setChordProgressive(quiz, true))}
        disabled={busy}
      >
        {level && step && (
          <>
            <p className="level-line">
              Level {level === "triads" ? 1 : 2} of 2 · {GROUP_LABELS[level]}
            </p>
            <div className="step-line">
              <button
                type="button"
                className="step-button"
                aria-label="Step down"
                onClick={() => update(stepChordBy(quiz, -1))}
                disabled={
                  busy ||
                  (chordPlaceOf(step, level) <= 1 && !previousChordLevel(level))
                }
              >
                ‹
              </button>
              <p role="status">{stepText(level, step)}</p>
              <button
                type="button"
                className="step-button"
                aria-label="Step up"
                onClick={() => update(stepChordBy(quiz, 1))}
                disabled={
                  busy ||
                  (chordPlaceOf(step, level) >= finalChordPlace(level) &&
                    !nextChordLevel(level))
                }
              >
                ›
              </button>
              <CourseBar
                steps={lastChordStep(level)}
                step={step.step}
                drills={CHORD_DRILLS.length}
                drill={step.drill}
                fill={towardsMoveOn(step, level)}
                complete={step.step >= finalChordStep(level)}
              />
            </div>
            <CourseNext {...nextUp(level, step)} />
          </>
        )}
      </Course>

      {/* What to do, then how it went, in the same place, so the answers
          under it don't move at an answer. */}
      <div className="result-slot">
        {lastResult ? (
          <p role="status" className={lastResult.correct ? "correct" : "wrong"}>
            {lastResult.correct
              ? `Correct: ${QUALITY_INFO[asked].label}, ${symbol} (${notes}).`
              : `Not quite: it was ${QUALITY_INFO[asked].label}, ${symbol} (${notes}). You chose ${QUALITY_INFO[lastResult.chosen].label}.`}
            {/* What the line under the keyboard shows at rest (#23), said
                with the result, as it's announced as the answer is given. */}{" "}
            <span className="visually-hidden">{keysText}</span>
            <News news={news} inResult />
          </p>
        ) : (
          <p className="intro">
            <News news={news} />
            {!started && "Listen to the chord and name its quality."}
          </p>
        )}
      </div>

      <div className="answers" role="group" aria-label="Answers">
        {settings.chosen.map((quality, index) => {
          const mark = !lastResult
            ? null
            : quality === asked
              ? "✓"
              : quality === lastResult.chosen
                ? "✗"
                : null;
          const className = [
            "answer",
            mark === "✓" ? "right" : mark === "✗" ? "picked" : null,
          ]
            .filter(Boolean)
            .join(" ");
          return (
            <button
              key={quality}
              type="button"
              className={className}
              onClick={() => (lastResult ? hear(quality) : answer(quality))}
              disabled={!heard}
              aria-pressed={lastResult?.chosen === quality}
              aria-keyshortcuts={String(index + 1)}
            >
              <span className="answer-label" data-key={String(index + 1)}>
                {lastResult && <PlayIcon />}
                {QUALITY_INFO[quality].label}
              </span>
              {mark && (
                <span className="mark" aria-hidden="true">
                  {" "}
                  {mark}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {status === "loading" && <p role="status">Loading piano…</p>}
      {status === "error" && (
        <p role="alert">
          Couldn't load the piano sounds. Check your connection and try again.
        </p>
      )}

      <p role="status" className="now-playing">
        {introText}
      </p>
      {lastResult && (
        // Only for screen readers, which don't get the play icons that show
        // the same on the chords.
        <p className="visually-hidden">
          Tap a chord to hear it from the same root.
        </p>
      )}

      {/* The buttons in a bar that stays at the bottom of the screen while
          the exercise is in view. Compare and Next join it after an
          answer, so nothing on the page moves to make room for them. */}
      {!lastResult && <KeyboardRoom />}
      <div className="action-bar keyboard-bar" ref={bar}>
        {lastResult && (
          // After an answer the keyboard joins the bar, as Compare and Next
          // do, so it's in view next to Replay and Compare (#23, #29).
          <div className="bar-keyboard">
            <Keyboard
              low={lowestNote(question, GROUP_QUALITIES[settings.group])}
              lit={(shown ?? restingKeys).map(litKey)}
              marked={rootKey === undefined ? [] : [rootKey]}
            />
            {/* It says in words which chord the keys show, your choice or
                the one asked, so that doesn't rest on the keys alone, and
                at rest the notes' octaves and the inversion. Always there
                with the keyboard, so the bar doesn't change height as
                sounds start and end. The result says the same at rest for
                screen readers. */}
            <p className="now-playing">
              <span role="status">
                {sounding &&
                  `Playing: ${playingText(sounding, asked, lastResult.chosen)}`}
              </span>
              {!sounding && shown === null && (
                <span className="at-rest" aria-hidden="true">
                  {inOctaves} · {inversionText}
                </span>
              )}
            </p>
          </div>
        )}
        <div className="controls action-row">
          <button
            type="button"
            className={heard ? "tonal" : "filled"}
            onClick={playQuestion}
            data-key="A"
            aria-keyshortcuts="A"
          >
            {heard ? "Replay" : "Play"}
          </button>
          {lastResult && !lastResult.correct && (
            <button
              type="button"
              className="tonal"
              onClick={() => compare(lastResult.chosen)}
              data-key="C"
              aria-keyshortcuts="C"
            >
              Compare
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
          <p>Reset your chord stats on this device? This can't be undone.</p>
          <button
            type="button"
            className="filled"
            onClick={() => {
              setQuiz(resetChordTally(quiz));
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
              <th scope="col">Chord</th>
              <th scope="col">Together</th>
              <th scope="col">Broken</th>
            </tr>
          </thead>
          <tbody>
            {GROUP_QUALITIES[settings.group].map((quality) => (
              <tr key={quality}>
                <th scope="row">{QUALITY_INFO[quality].label}</th>
                <td>{tallyText(tally.together[quality])}</td>
                <td>{tallyText(tally.broken[quality])}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
