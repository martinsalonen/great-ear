import { useEffect, useEffectEvent, useRef, useState } from "react";
import { NEWEST_ANSWERS, RIGHT_POINTS } from "../core/progress";
import {
  PROGRESSION_DRILLS,
  PROGRESSION_LEVELS,
  PROGRESSION_WRONG_POINTS,
  STEP_CHORDS,
  TO_MOVE_ON,
  drillsAt,
  finalProgressionPlace,
  finalProgressionStep,
  introductionAt,
  lastProgressionStep,
  newestStillNeeded,
  nextProgressionLevel,
  previousProgressionLevel,
  progressionPlaceOf,
  towardsMoveOn,
  type ProgressionStepProgress,
} from "../core/progressionProgress";
import {
  canToggle,
  canUseLength,
  changeMode,
  changeProgressionSettings,
  chosenOf,
  currentProgressionLevel,
  currentProgressionStep,
  currentSlot,
  enterChord,
  fromSavedProgressions,
  nextProgressionQuestion,
  progressionTotals,
  resetProgressionTally,
  setProgressionProgressive,
  speedOf,
  startProgressionCourse,
  stepProgressionBy,
  takeBack,
  toSavedProgressions,
  tallyOf,
  toggleNumeral,
  type ProgressionQuizState,
  type ProgressionTally,
} from "../core/progressionQuiz";
import {
  answerPlayback,
  comparePlayback,
  endOf,
  numeralPlayback,
  phrasesPlayback,
  questionPlayback,
  slotPlayback,
  type Playback,
} from "../core/progressionSchedule";
import {
  HOME,
  LENGTHS,
  LEVEL_NUMERALS,
  MODE_NUMERALS,
  NUMERAL_INFO,
  chordName,
  keyLabel,
  numeralLabel,
  numeralName,
  type Mode,
  type Numeral,
  type ProgressionLevel,
} from "../core/progressions";
import { ROTATIONS, type Rotation } from "../core/quiz";
import { accuracy } from "../core/stats";
import { answerColumns } from "./answerLayout";
import { latestCues } from "../audio/cues";
import { audioModule } from "./audioModule";
import { Course, CourseBar, CourseNext, ResultSlot, Segmented } from "./course";
import { ActionBar, ExerciseHeading, QuestionActions } from "./Exercise";
import { PlayIcon } from "./PlayIcon";
import { progressionShortcutFor } from "./shortcuts";
import {
  PROGRESSIONS_KEY,
  loadPreference,
  loadSaved,
  save,
  savePreference,
} from "./storage";

/**
 * Whether the settings were last left open, as a preference. Not under its
 * first name, "progressions-settings-open": earlier versions opened the
 * settings by themselves on a wide screen and stored that there as the
 * learner's choice.
 */
const SETTINGS_OPEN = "progressions-settings-left-open";

type PianoStatus = "idle" | "loading" | "ready" | "error";

/** The slot rows: your answer, and after a wrong one the progression's. */
type Row = "mine" | "asked";
type Heard = "intro" | "question";

const PRACTICE_OPTIONS: { value: "free" | "progressive"; label: string }[] = [
  { value: "free", label: "Free" },
  { value: "progressive", label: "Progressive" },
];

const MODE_OPTIONS: { value: Mode; label: string }[] = [
  { value: "major", label: "Major" },
  { value: "minor", label: "Minor" },
];

const LEVEL_LABELS: Record<ProgressionLevel, string> = {
  major: "Major",
  minor: "Minor",
  borrowed: "Borrowed chords in major",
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

/** Each drill as the step line names it, and as it's announced. */
const DRILL_NAMES = ["3 chords", "new key", "4 chords", "5 chords"];
const DRILL_NEWS = ["", "a new key every question", "4 chords", "5 chords"];
/** And as the next round (`CourseNext`), short enough for one line. */
const NEXT_ROUNDS = [
  "",
  "changing keys",
  "4 chords at a time",
  "5 chords at a time",
];

function tallyText({ answered, correct }: ProgressionTally): string {
  if (!answered) return "–";
  return `${correct} of ${answered} (${accuracy(correct, answered)}%)`;
}

/** "Step 2 of 5 · new key · 4/24 points · ii: 1 of 5". */
function stepText(
  level: ProgressionLevel,
  progress: ProgressionStepProgress,
): string {
  const { step, points } = progress;
  if (step >= finalProgressionStep(level)) {
    return `${LEVEL_LABELS[level]} complete`;
  }
  const where = `Step ${step} of ${lastProgressionStep(level)} · ${DRILL_NAMES[progress.drill] ?? ""}`;
  const started =
    points > 0 || Object.values(progress.newest).some((n) => (n ?? 0) > 0);
  if (!started) return `${where} · 0/${TO_MOVE_ON} points`;
  const counts = newestStillNeeded(level, progress).filter(
    ({ needed }) => needed > 0,
  );
  const counted = `${where} · ${points}/${TO_MOVE_ON} points`;
  return counts.length
    ? `${counted} · ${counts
        .map(
          ({ numeral }) =>
            `${numeralLabel(numeral)}: ${progress.newest[numeral] ?? 0} of ${NEWEST_ANSWERS}`,
        )
        .join(" · ")}`
    : counted;
}

/** What comes after this drill, for `CourseNext`. */
function nextUp(level: ProgressionLevel, progress: ProgressionStepProgress) {
  const { step, drill } = progress;
  const complete = step >= finalProgressionStep(level);
  const last = complete || drill + 1 >= drillsAt(level, step);
  // What the step itself adds; steps count from 1.
  const adds = STEP_CHORDS[level][step]?.map(numeralLabel).join(" and ");
  const after = adds ? null : nextProgressionLevel(level);
  return {
    round: last ? null : (NEXT_ROUNDS[drill + 1] ?? null),
    step: adds ? { number: step + 1, adds } : null,
    level: after && {
      number: PROGRESSION_LEVELS.indexOf(after) + 1,
      name: after === "borrowed" ? "Borrowed" : LEVEL_LABELS[after],
    },
  };
}

/**
 * The chord-progressions exercise (#164, #167): a progression plays in a
 * major or minor key, starting on its home chord, and you name each chord
 * after it.
 */
export function ProgressionQuiz() {
  const [quiz, setQuiz] = useState<ProgressionQuizState>(
    () =>
      fromSavedProgressions(loadSaved(PROGRESSIONS_KEY)) ??
      startProgressionCourse(),
  );
  useEffect(() => save(toSavedProgressions(quiz), PROGRESSIONS_KEY), [quiz]);
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [heard, setHeard] = useState<Heard | null>(null);
  const canAnswer = heard === "question";
  // What to do is shown until the first question is heard.
  const [started, setStarted] = useState(false);
  // How to listen, and to take a chord back, until the first is answered.
  const [answeredOne, setAnsweredOne] = useState(false);
  const [status, setStatus] = useState<PianoStatus>("idle");
  const [busy, setBusy] = useState(false);
  // The slot sounding, outlined, and the line under the slots; after a
  // wrong answer, in which row: yours or the progression's (#168).
  const [sounding, setSounding] = useState<number | null>(null);
  const [soundRow, setSoundRow] = useState<Row>("mine");
  const [playingText, setPlayingText] = useState("");
  // A chord tapped among the answers, outlined there while it sounds.
  const [soundAnswer, setSoundAnswer] = useState<Numeral | null>(null);
  const endTimer = useRef<number | null>(null);
  // An older playback's cues can't outline a slot once a newer one starts.
  const latestOnly = useRef(latestCues());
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

  /**
   * Plays a playback, outlining each chord's slot as it sounds and saying
   * what's heard where the playback names it. Only the question lets
   * the answers in. `tapped` is the answer it plays, if it plays one.
   */
  async function play(
    playback: Playback,
    {
      markHeard,
      row = "mine",
      tapped,
    }: { markHeard?: Heard; row?: Row; tapped?: Numeral } = {},
  ) {
    setSoundRow(row);
    if (status !== "ready") setStatus("loading");
    setBusy(true);
    setSounding(null);
    setSoundAnswer(null);
    setPlayingText("");
    if (endTimer.current !== null) window.clearTimeout(endTimer.current);
    const end = endOf(playback);
    // Before the wait for the piano below, in which the last playback's
    // cues could still run (#169).
    const cues = latestOnly.current.latest([
      ...playback.chords.map((chord) => ({
        time: chord.start,
        run: () => {
          if (chord.row) setSoundRow(chord.row);
          setSounding(chord.slot);
          setSoundAnswer(tapped ?? null);
          if (chord.label !== null) setPlayingText(chord.label);
        },
      })),
      {
        time: end,
        run: () => {
          setSounding(null);
          setSoundAnswer(null);
          setPlayingText("");
        },
      },
    ]);
    try {
      const { loadPiano } = await audioModule();
      const piano = await loadPiano();
      if (left.current.signal.aborted) return;
      piano.play(playback.events, cues);
      setStatus("ready");
      // A failed introduction must still be waiting on the next Play.
      if (markHeard) setHeard(markHeard);
      if (markHeard === "question") setStarted(true);
      if (endTimer.current !== null) window.clearTimeout(endTimer.current);
      endTimer.current = window.setTimeout(() => setBusy(false), end * 1000);
    } catch {
      setStatus("error");
      setBusy(false);
    }
  }

  const { question, settings, lastResult, tally, entered } = quiz;

  /** After an answer: one of the answers' chords, in the question's key. */
  function hearNumeral(numeral: Numeral) {
    void play(numeralPlayback(question, numeral), { tapped: numeral });
  }

  const level = currentProgressionLevel(quiz);
  const step = currentProgressionStep(quiz);
  const chosen = chosenOf(settings);
  const { mode } = settings;
  // Screen readers can pronounce IV and iv alike during the introduction.
  const playingNumeral =
    level === "borrowed"
      ? chosen.find((n) => numeralLabel(n) === playingText)
      : undefined;
  const home = HOME[question.mode];
  // Before the answer: the slot the next chord goes in, and the one named
  // last, which has the ×.
  const current = currentSlot(quiz);
  const latest = quiz.named[quiz.named.length - 1];
  // After a wrong answer, a second row shows the progression (#168).
  const twoRows = !!lastResult && !lastResult.correct.every(Boolean);
  const lit = (row: Row, slot: number) =>
    sounding === slot && (row === soundRow || !twoRows) ? "sounding" : null;

  function playQuestion() {
    const waiting = quiz.introduced;
    if (waiting !== null && quiz.progressive && heard === null && !lastResult) {
      introduce(quiz, waiting);
      return;
    }
    // After an answer, said apart from "Your answer", in its own row.
    void play(
      questionPlayback(
        question,
        lastResult ? "The progression" : undefined,
        // After an answer, at the speed it was heard at.
        lastResult?.speed ?? speedOf(quiz),
      ),
      { markHeard: "question", row: "asked" },
    );
  }

  /** A step's introduction: its phrases, each chord named. */
  function introduce(state: ProgressionQuizState, at: number) {
    const intro = introductionAt(state.level, at);
    if (!intro) return;
    // Introductions slow, so each chord can be heard (#170).
    void play(phrasesPlayback(state.question, intro.phrases, "slow"), {
      markHeard: "intro",
    });
  }

  function enter(numeral: Numeral) {
    setQuiz(enterChord(quiz, numeral));
  }

  /** After a wrong answer: the progression as you answered it (#168). */
  function hearAnswer() {
    if (!lastResult) return;
    const playback = level === "borrowed" ? comparePlayback : answerPlayback;
    void play(playback(question, lastResult.chosen, lastResult.speed));
  }

  function next() {
    const state = nextProgressionQuestion(quiz);
    setAnsweredOne(true);
    setQuiz(state);
    setHeard(null);
    if (state.introduced !== null && state.progressive) {
      introduce(state, state.introduced);
      return;
    }
    void play(questionPlayback(state.question, undefined, speedOf(state)), {
      markHeard: "question",
    });
  }

  function update(state: ProgressionQuizState) {
    if (state.question !== quiz.question) setHeard(null);
    setQuiz(state);
  }

  // Keyboard shortcuts, with the same rules as the buttons.
  const tabbed = useRef(false);
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === "Tab") tabbed.current = true;
    if (event.defaultPrevented) return;
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest(".settings, input, select, textarea")) return;
    const shortcut = progressionShortcutFor(event);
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
        const numeral = chosen[shortcut.index];
        if (!canAnswer || numeral === undefined) return;
        if (lastResult) hearNumeral(numeral);
        else enter(numeral);
        break;
      }
      case "back": {
        if (lastResult) return;
        const back = takeBack(quiz);
        if (back === quiz) return;
        setQuiz(back);
        break;
      }
      case "play":
        playQuestion();
        break;
      case "next":
        if (lastResult) next();
        break;
      case "compare":
        if (!lastResult || lastResult.correct.every(Boolean)) return;
        hearAnswer();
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

  const keyName = keyLabel(question.mode, question.tonic);
  const name = (n: Numeral) => chordName(question.mode, question.tonic, n);
  const asked = question.chords;
  const allRight = lastResult?.correct.every(Boolean) ?? false;
  // The result in one line (#168): your progression beside the real one,
  // which the two rows show chord by chord.
  const numerals = asked.map(numeralLabel).join(" – ");
  const chords = `${keyName} (${asked.map(name).join(", ")})`;
  const yoursText = lastResult
    ? [home, ...lastResult.chosen].map(numeralLabel).join(" – ")
    : "";
  const group = level ?? mode;
  const total = progressionTotals(tally, group);
  // Choices greyed out because the chords left couldn't make a progression.
  const someBlocked =
    !quiz.progressive &&
    (MODE_NUMERALS[mode].some(
      (n) => n !== HOME[mode] && !canToggle(settings, n),
    ) ||
      LENGTHS.some((length) => !canUseLength(settings, length)));
  const summary = [
    LEVEL_LABELS[mode],
    chosen.map(numeralLabel).join(" "),
    `${settings.length} chords`,
    settings.keyRotation === "manual"
      ? "key stays"
      : settings.keyRotation === 1
        ? "new key every question"
        : `new key every ${settings.keyRotation}`,
  ].join(" · ");

  // What just changed, for `ResultSlot`.
  const introduction =
    level && quiz.introduced !== null
      ? introductionAt(level, quiz.introduced)
      : undefined;
  const news =
    level && step
      ? [
          quiz.enteredLevel &&
            `Level ${PROGRESSION_LEVELS.indexOf(quiz.enteredLevel) + 1} of ${PROGRESSION_LEVELS.length}: ${LEVEL_LABELS[quiz.enteredLevel]}`,
          introduction
            ? level === "borrowed"
              ? introduction.text
              : `New: ${introduction.text}`
            : null,
          quiz.reached === null
            ? null
            : quiz.reached === "complete"
              ? quiz.courseNext
                ? `Level up! ${LEVEL_LABELS[level]} complete. Next: ${LEVEL_LABELS[quiz.courseNext]}.`
                : `${LEVEL_LABELS[level]} complete!`
              : `New: ${DRILL_NEWS[quiz.reached] ?? ""}`,
        ]
      : [];

  // With a result, a new chord is only named: its introduction comes next.
  const resultNews =
    level && quiz.introduced !== null
      ? (STEP_CHORDS[level][quiz.introduced - 1] ?? []).map((numeral) =>
          level === "borrowed" && numeral === "vi"
            ? "vi returns"
            : `New: ${numeralLabel(numeral)}`,
        )
      : news;

  return (
    <section
      aria-labelledby="progressions-heading"
      className="quiz-page progression-page"
      data-level={level}
    >
      <ExerciseHeading exercise="progressions" mode={LEVEL_LABELS[mode]}>
        Chord progressions
      </ExerciseHeading>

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
          name="progression-practice"
          options={PRACTICE_OPTIONS}
          value={quiz.progressive ? "progressive" : "free"}
          onChange={(value) =>
            update(setProgressionProgressive(quiz, value === "progressive"))
          }
          disabled={busy}
          hint={
            quiz.progressive
              ? `Starts in major keys with I, IV and V and adds the next chord as you earn points: ${RIGHT_POINTS} for each chord named right, minus ${PROGRESSION_WRONG_POINTS} for each wrong one, ${TO_MOVE_ON} to move on. Each step goes from ${PROGRESSION_DRILLS[0]?.length ?? 3} chords in one key to a new key every question, then ${PROGRESSION_DRILLS[2]?.length ?? 4} chords; the last step adds 5. Each target needs ${NEWEST_ANSWERS} right per drill. Choosing it wrongly takes one off its count. After Major and Minor, Borrowed chords in major trains ♭VII, then IV and iv, then vi and ♭VI.`
              : undefined
          }
        />

        {level === "borrowed" ? (
          <p className="segmented-hint">
            I is home. A flat lowers the root by a semitone. After a mistake,
            Compare plays your answer and then the progression. Switch to Free
            to choose your own chords.
          </p>
        ) : (
          <>
            <Segmented
              legend="Key"
              name="progression-mode"
              options={MODE_OPTIONS}
              value={mode}
              onChange={(value) => update(changeMode(quiz, value))}
              disabled={busy}
            />

            <fieldset className="segmented" disabled={busy}>
              <legend>Chords</legend>
              <div
                className="interval-chips"
                role="group"
                aria-label="Practise"
              >
                {MODE_NUMERALS[mode].map((numeral) => {
                  const checked = chosen.includes(numeral);
                  return (
                    <label key={numeral} className="chip">
                      <input
                        type="checkbox"
                        aria-label={numeralName(numeral)}
                        checked={checked}
                        disabled={!canToggle(settings, numeral)}
                        onChange={() => update(toggleNumeral(quiz, numeral))}
                      />
                      {numeralLabel(numeral)}
                    </label>
                  );
                })}
              </div>
              <p className="segmented-hint">
                {mode === "major"
                  ? "Upper case is a major chord, lower case minor, ° diminished. I always starts the progression."
                  : "Upper case is a major chord, lower case minor; ♭ means the chord's root is a semitone below the major scale's. i always starts the progression."}
              </p>
            </fieldset>

            <fieldset className="segmented" disabled={busy}>
              <legend>Length</legend>
              <div className="segments">
                {LENGTHS.map((length) => (
                  <label key={length}>
                    <input
                      type="radio"
                      name="progression-length"
                      value={length}
                      checked={settings.length === length}
                      disabled={!canUseLength(settings, length)}
                      onChange={() =>
                        update(changeProgressionSettings(quiz, { length }))
                      }
                    />
                    {length} chords
                  </label>
                ))}
              </div>
              {someBlocked && (
                <p className="segmented-hint">
                  Greyed out: with those chords, a progression that long would
                  have a chord you could name without listening.
                </p>
              )}
            </fieldset>

            <div className="settings-row">
              <fieldset className="key-picker" disabled={busy}>
                <legend>Change automatically</legend>
                <label>
                  Key changes
                  <select
                    value={String(settings.keyRotation)}
                    onChange={(event) => {
                      const chosen = parseRotation(event.target.value);
                      if (chosen !== undefined) {
                        update(
                          changeProgressionSettings(quiz, {
                            keyRotation: chosen,
                          }),
                        );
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
            </div>
          </>
        )}
      </details>

      <Course
        progressive={quiz.progressive}
        onResume={() => update(setProgressionProgressive(quiz, true))}
        disabled={busy}
      >
        {level && step && (
          <>
            <p className="level-line">
              Level {PROGRESSION_LEVELS.indexOf(level) + 1} of{" "}
              {PROGRESSION_LEVELS.length} · {LEVEL_LABELS[level]}
            </p>
            <div className="step-line">
              <button
                type="button"
                className="step-button"
                aria-label="Step down"
                onClick={() => update(stepProgressionBy(quiz, -1))}
                disabled={
                  busy ||
                  (progressionPlaceOf(level, step) <= 1 &&
                    !previousProgressionLevel(level))
                }
              >
                ‹
              </button>
              <p role="status">{stepText(level, step)}</p>
              <button
                type="button"
                className="step-button"
                aria-label="Step up"
                onClick={() => update(stepProgressionBy(quiz, 1))}
                disabled={
                  busy ||
                  (progressionPlaceOf(level, step) >=
                    finalProgressionPlace(level) &&
                    !nextProgressionLevel(level))
                }
              >
                ›
              </button>
              <CourseBar
                steps={lastProgressionStep(level)}
                step={step.step}
                drills={PROGRESSION_DRILLS.length}
                drillsAt={(at) => drillsAt(level, at)}
                drill={step.drill}
                fill={towardsMoveOn(level, step)}
                complete={step.step >= finalProgressionStep(level)}
              />
            </div>
            <CourseNext {...nextUp(level, step)} />
          </>
        )}
      </Course>

      <ResultSlot
        correct={lastResult ? allRight : undefined}
        news={lastResult ? resultNews : news}
        prompt="Name the chords in order."
        instructions={
          !started && (
            <span>
              Listen to the progression and name each chord after the first,{" "}
              {numeralLabel(home)}.
            </span>
          )
        }
      >
        {allRight ? (
          `Correct: ${numerals} in ${chords}.`
        ) : (
          <>
            Not quite:{" "}
            <span className="sequences">{`you named ${yoursText}; it was ${numerals} in `}</span>
            {chords}.
          </>
        )}
      </ResultSlot>

      {twoRows && (
        <p className="slots-label" aria-hidden="true">
          Your answer
        </p>
      )}
      <ol
        className="slots"
        aria-label="Your answer"
        style={{ "--slots": asked.length } as React.CSSProperties}
      >
        {asked.map((numeral, slot) => {
          if (slot === 0) {
            const className = ["slot", "given", lit("mine", 0)]
              .filter(Boolean)
              .join(" ");
            // Tappable before an answer too, to hear home again (#167's
            // review); that doesn't count as hearing the question.
            return (
              <li key={slot}>
                <button
                  type="button"
                  className={className}
                  onClick={() => void play(slotPlayback(question, 0))}
                  aria-label={`Chord 1: ${numeralName(numeral)}, given. Play`}
                >
                  <PlayIcon />
                  {numeralLabel(numeral)}
                </button>
              </li>
            );
          }
          if (!lastResult) {
            // The chord named last has a ⌫ to remove it, as Backspace
            // does (#168); the next chord named goes in the first empty
            // slot.
            const entry = entered[slot - 1];
            const className = [
              "slot",
              slot - 1 === current ? "current" : null,
              lit("mine", slot),
            ]
              .filter(Boolean)
              .join(" ");
            return (
              <li key={slot}>
                <span
                  className={className}
                  aria-label={`Chord ${slot + 1}: ${entry ? numeralName(entry) : "not named yet"}`}
                >
                  {entry ? numeralLabel(entry) : ""}
                  {entry && slot - 1 === latest && (
                    <button
                      type="button"
                      className="slot-remove"
                      aria-keyshortcuts="Backspace"
                      onClick={() => setQuiz(takeBack(quiz))}
                      aria-label={`Remove chord ${slot + 1}, ${numeralName(entry)}`}
                    >
                      ⌫
                    </button>
                  )}
                </span>
              </li>
            );
          }
          const mine = lastResult.chosen[slot - 1] ?? numeral;
          const right = lastResult.correct[slot - 1] ?? false;
          const className = [
            "slot",
            right ? "right" : "picked",
            lit("mine", slot),
          ]
            .filter(Boolean)
            .join(" ");
          return (
            <li key={slot}>
              <button
                type="button"
                className={className}
                onClick={() =>
                  void play(slotPlayback(question, slot, lastResult.chosen))
                }
                aria-label={
                  right
                    ? `Chord ${slot + 1}: ${numeralName(numeral)}, right. Play it`
                    : `Chord ${slot + 1}: you chose ${numeralName(mine)}; it was ${numeralName(numeral)}. Play your chord`
                }
              >
                <PlayIcon />
                {numeralLabel(mine)}
                <span className="mark" aria-hidden="true">
                  {right ? "✓" : "✗"}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      {twoRows && lastResult && (
        <>
          <p className="slots-label" aria-hidden="true">
            The progression
          </p>
          <ol
            className="slots"
            aria-label="The progression"
            style={{ "--slots": asked.length } as React.CSSProperties}
          >
            {asked.map((numeral, slot) => {
              // The chords you missed, in the right answer's colour.
              const missed = slot > 0 && !lastResult.correct[slot - 1];
              const className = [
                "slot",
                slot === 0 ? "given" : null,
                missed ? "right" : null,
                lit("asked", slot),
              ]
                .filter(Boolean)
                .join(" ");
              return (
                <li key={slot}>
                  <button
                    type="button"
                    className={className}
                    onClick={() =>
                      void play(slotPlayback(question, slot), { row: "asked" })
                    }
                    aria-label={`Chord ${slot + 1} of the progression: ${numeralName(numeral)}. Play it`}
                  >
                    <PlayIcon />
                    {numeralLabel(numeral)}
                  </button>
                </li>
              );
            })}
          </ol>
        </>
      )}
      {/* Always there, so the page doesn't jump as sounds start and end. */}
      <p role="status" className="now-playing">
        {/* An answer tapped is outlined, so only a screen reader needs its
            name here. */}
        <span className={soundAnswer ? "visually-hidden" : undefined}>
          {playingText}
          {playingNumeral && (
            <span className="visually-hidden">
              , {NUMERAL_INFO[playingNumeral].spoken}
            </span>
          )}
        </span>
      </p>

      <div
        className="answers tiles numerals"
        role="group"
        aria-label="Answers"
        data-columns={answerColumns(chosen.length)}
      >
        {chosen.map((numeral, index) => (
          <button
            key={numeral}
            type="button"
            className={soundAnswer === numeral ? "answer sounding" : "answer"}
            onClick={() => (lastResult ? hearNumeral(numeral) : enter(numeral))}
            disabled={!canAnswer}
            aria-label={numeralName(numeral)}
            aria-keyshortcuts={String(index + 1)}
          >
            <span className="answer-label" data-key={String(index + 1)}>
              {lastResult && <PlayIcon />}
              {numeralLabel(numeral)}
            </span>
          </button>
        ))}
      </div>
      {/* Leave room for the second row of chords. On the first question
          the listening tip uses that space. */}
      <div className={twoRows ? undefined : "hint-slot"}>
        {!lastResult && !answeredOne && (
          <p className="hint">
            Use the first chord as home.{" "}
            {level === "borrowed"
              ? "Listen for the root in the bass and for major or minor above it."
              : "Listen to the bass: it's the chord's root."}
            {entered.some(Boolean) &&
              " Tap ⌫ (or press Backspace) to remove the last chord."}
          </p>
        )}

        {lastResult && (
          // Only for screen readers: the play icons show the same.
          <p className="visually-hidden">
            {allRight
              ? "Tap a chord above to hear it again, or a numeral below to hear that chord."
              : level === "borrowed"
                ? "Compare plays your answer, then the progression. Replay plays the progression alone."
                : "Replay plays the progression, Your answer what you named. Tap any chord above, or a numeral below, to hear it."}
          </p>
        )}
      </div>

      {status === "loading" && <p role="status">Loading piano…</p>}
      {status === "error" && (
        <p role="alert">
          Couldn't load the piano sounds. Check your connection and try again.
        </p>
      )}

      {/* The buttons in a bar that stays at the bottom of the screen while
          the exercise is in view. Your answer and Next join it after an
          answer, so nothing on the page moves to make room for them. */}
      <ActionBar>
        <QuestionActions
          heard={canAnswer}
          onPlay={playQuestion}
          onCompare={twoRows ? hearAnswer : undefined}
          compareLabel={level === "borrowed" ? "Compare" : "Your answer"}
          onNext={lastResult ? next : undefined}
        />
      </ActionBar>

      <h3>Your stats</h3>
      <p data-testid="totals">
        {total.answered} chords named in{" "}
        {level === "borrowed" ? LEVEL_LABELS.borrowed : `${mode} keys`},{" "}
        {total.correct} right ({accuracy(total.correct, total.answered)}%)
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
            Reset your chord-progression stats on this device? This can't be
            undone.
          </p>
          <button
            type="button"
            className="filled"
            onClick={() => {
              setQuiz(resetProgressionTally(quiz));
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
              <th scope="col">Right</th>
            </tr>
          </thead>
          <tbody>
            {LEVEL_NUMERALS[group].map((numeral) => (
              <tr key={numeral}>
                <th scope="row">{numeralLabel(numeral)}</th>
                <td>{tallyText(tallyOf(tally, group, numeral))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
