import { useEffect, useEffectEvent, useRef, useState } from "react";
import { NEWEST_ANSWERS, RIGHT_POINTS, WRONG_POINTS } from "../core/progress";
import {
  FINAL_PROGRESSION_STEP,
  INTRODUCTIONS,
  LAST_PROGRESSION_STEP,
  PROGRESSION_DRILLS,
  TO_MOVE_ON,
  drillsAt,
  finalProgressionPlace,
  newestStillNeeded,
  progressionPlaceOf,
  towardsMoveOn,
  type ProgressionStepProgress,
} from "../core/progressionProgress";
import {
  canToggle,
  canUseLength,
  changeProgressionSettings,
  enterChord,
  fromSavedProgressions,
  nextProgressionQuestion,
  progressionTotals,
  resetProgressionTally,
  setProgressionProgressive,
  slotsToAnswer,
  startProgressionCourse,
  stepProgressionBy,
  takeBack,
  toSavedProgressions,
  toggleNumeral,
  type ProgressionQuizState,
  type ProgressionTally,
} from "../core/progressionQuiz";
import {
  comparisonPlayback,
  endOf,
  numeralPlayback,
  phrasesPlayback,
  questionPlayback,
  slotPlayback,
  type Playback,
} from "../core/progressionSchedule";
import {
  LENGTHS,
  NUMERALS,
  chordName,
  majorKeyName,
  numeralLabel,
  type Numeral,
} from "../core/progressions";
import { ROTATIONS, type Rotation } from "../core/quiz";
import { accuracy } from "../core/stats";
import { audioModule } from "./audioModule";
import { CourseBar, Segmented } from "./course";
import { progressionShortcutFor } from "./shortcuts";
import {
  PROGRESSIONS_KEY,
  loadPreference,
  loadSaved,
  save,
  savePreference,
} from "./storage";

/** Whether the settings were left open, on this device. */
const SETTINGS_OPEN = "progressions-settings-open";

type PianoStatus = "idle" | "loading" | "ready" | "error";

const PRACTICE_OPTIONS: { value: "free" | "progressive"; label: string }[] = [
  { value: "free", label: "Free" },
  { value: "progressive", label: "Progressive" },
];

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

function tallyText({ answered, correct }: ProgressionTally): string {
  if (!answered) return "–";
  return `${correct} of ${answered} (${accuracy(correct, answered)}%)`;
}

/** The settings start open on a wide screen, folded on a phone. */
function wideScreen(): boolean {
  return window.matchMedia("(min-width: 40rem)").matches;
}

/** "Step 2 of 5 · new key · 4/24 points · ii: 1 of 5". */
function stepText(progress: ProgressionStepProgress): string {
  const { step, points } = progress;
  if (step >= FINAL_PROGRESSION_STEP) return "Major complete";
  const where = `Step ${step} of ${LAST_PROGRESSION_STEP} · ${DRILL_NAMES[progress.drill] ?? ""}`;
  const started =
    points > 0 || Object.values(progress.newest).some((n) => (n ?? 0) > 0);
  if (!started) return where;
  const counts = newestStillNeeded(progress).filter(({ needed }) => needed > 0);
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

/**
 * The chord-progressions exercise (#164): a progression plays in a major
 * key, starting on I, and you name each chord after it.
 */
export function ProgressionQuiz() {
  const [quiz, setQuiz] = useState<ProgressionQuizState>(
    () =>
      fromSavedProgressions(loadSaved(PROGRESSIONS_KEY)) ??
      startProgressionCourse(),
  );
  useEffect(() => save(toSavedProgressions(quiz), PROGRESSIONS_KEY), [quiz]);
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [heard, setHeard] = useState(false);
  const [status, setStatus] = useState<PianoStatus>("idle");
  const [busy, setBusy] = useState(false);
  // The slot sounding, outlined, and the line under the slots.
  const [sounding, setSounding] = useState<number | null>(null);
  const [playingText, setPlayingText] = useState("");
  const endTimer = useRef<number | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(() => {
    const remembered = loadPreference(SETTINGS_OPEN);
    return typeof remembered === "boolean" ? remembered : wideScreen();
  });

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
   * what's heard where the playback names it; `markHeard` lets the
   * answers in.
   */
  async function play(playback: Playback, markHeard = true) {
    if (status !== "ready") setStatus("loading");
    setBusy(true);
    setSounding(null);
    setPlayingText("");
    if (endTimer.current !== null) window.clearTimeout(endTimer.current);
    const end = endOf(playback);
    const cues = [
      ...playback.chords.map((chord) => ({
        time: chord.start,
        run: () => {
          setSounding(chord.slot);
          if (chord.label !== null) setPlayingText(chord.label);
        },
      })),
      {
        time: end,
        run: () => {
          setSounding(null);
          setPlayingText("");
        },
      },
    ];
    try {
      const { loadPiano } = await audioModule();
      const piano = await loadPiano();
      if (left.current.signal.aborted) return;
      piano.play(playback.events, cues);
      setStatus("ready");
      if (markHeard) setHeard(true);
      if (endTimer.current !== null) window.clearTimeout(endTimer.current);
      endTimer.current = window.setTimeout(() => setBusy(false), end * 1000);
    } catch {
      setStatus("error");
      setBusy(false);
    }
  }

  const { question, settings, lastResult, tally, entered } = quiz;
  const step = quiz.progressive ? quiz.progress : null;

  // The introduction waiting before the course's first question: Play
  // plays it first, then the question.
  const [introHeard, setIntroHeard] = useState<number | null>(null);

  function playQuestion() {
    const waiting = quiz.introduced;
    if (
      waiting !== null &&
      quiz.progressive &&
      !heard &&
      !lastResult &&
      introHeard !== waiting
    ) {
      setIntroHeard(waiting);
      introduce(quiz, waiting);
      return;
    }
    void play(questionPlayback(question));
  }

  /** A step's introduction: its phrases, each chord named. */
  function introduce(state: ProgressionQuizState, at: number) {
    const intro = INTRODUCTIONS[at];
    if (!intro) return;
    void play(phrasesPlayback(state.question, intro.phrases), false);
  }

  function enter(numeral: Numeral) {
    setQuiz(enterChord(quiz, numeral));
  }

  function compare() {
    if (!lastResult) return;
    void play(comparisonPlayback(question, lastResult.chosen));
  }

  function next() {
    const state = nextProgressionQuestion(quiz);
    setQuiz(state);
    setHeard(false);
    if (state.introduced !== null && state.progressive) {
      setIntroHeard(state.introduced);
      introduce(state, state.introduced);
      return;
    }
    void play(questionPlayback(state.question));
  }

  function update(state: ProgressionQuizState) {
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
        const numeral = settings.chosen[shortcut.index];
        if (!heard || numeral === undefined) return;
        if (lastResult) void play(numeralPlayback(question, numeral));
        else enter(numeral);
        break;
      }
      case "back":
        if (lastResult || entered.length === 0) return;
        setQuiz(takeBack(quiz));
        break;
      case "play":
        playQuestion();
        break;
      case "next":
        if (lastResult) next();
        break;
      case "compare":
        if (!lastResult || lastResult.correct.every(Boolean)) return;
        compare();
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

  const keyName = majorKeyName(question.tonic);
  const asked = question.chords;
  const allRight = lastResult?.correct.every(Boolean) ?? false;
  const wrongSlots = lastResult
    ? lastResult.correct.flatMap((right, index) => (right ? [] : [index + 1]))
    : [];
  const progressionText = `${asked.map(numeralLabel).join(" – ")} in ${keyName}: ${asked
    .map((n) => chordName(question.tonic, n))
    .join(", ")}`;
  const mistakes = wrongSlots
    .map((slot) => {
      const it = asked[slot] ?? "I";
      const mine = lastResult?.chosen[slot - 1] ?? "I";
      return `chord ${slot + 1} was ${numeralLabel(it)} (${chordName(question.tonic, it)}), you chose ${numeralLabel(mine)}`;
    })
    .join("; ");
  const total = progressionTotals(tally);
  // Choices greyed out because the chords left couldn't make a progression.
  const someBlocked =
    !quiz.progressive &&
    (NUMERALS.some((n) => n !== "I" && !canToggle(settings, n)) ||
      LENGTHS.some((length) => !canUseLength(settings, length)));
  const summary = [
    settings.chosen.map(numeralLabel).join(" "),
    `${settings.length} chords`,
    settings.keyRotation === "manual"
      ? "key stays"
      : settings.keyRotation === 1
        ? "new key every question"
        : `new key every ${settings.keyRotation}`,
  ].join(" · ");

  return (
    <section aria-labelledby="progressions-heading">
      <h2 id="progressions-heading">Chord progressions</h2>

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
              ? `Starts with I, IV and V and adds the next chord as you earn points: ${RIGHT_POINTS} for each chord named right, minus ${WRONG_POINTS} for each wrong one, ${TO_MOVE_ON} to move on. Each step goes from ${PROGRESSION_DRILLS[0]?.length ?? 3} chords in one key to a new key every question, then ${PROGRESSION_DRILLS[2]?.length ?? 4} chords; the last step adds 5. Each new chord needs ${NEWEST_ANSWERS} right in each.`
              : undefined
          }
        />

        <fieldset className="segmented" disabled={busy}>
          <legend>Chords</legend>
          <div className="interval-chips" role="group" aria-label="Practise">
            {NUMERALS.map((numeral) => {
              const checked = settings.chosen.includes(numeral);
              return (
                <label key={numeral} className="chip">
                  <input
                    type="checkbox"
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
            Upper case is a major chord, lower case minor, ° diminished. I
            always starts the progression.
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
              Greyed out: with those chords, a progression that long would have
              a chord you could name without listening.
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
                      changeProgressionSettings(quiz, { keyRotation: chosen }),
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
      </details>

      <p>Listen to the progression and name each chord after the first, I.</p>

      {step && (
        <>
          <p className="level-line">Level 1 of 1 · Major</p>
          <div className="step-line">
            <button
              type="button"
              className="step-button"
              aria-label="Step down"
              onClick={() => update(stepProgressionBy(quiz, -1))}
              disabled={busy || progressionPlaceOf(step) <= 1}
            >
              ‹
            </button>
            <p role="status">{stepText(step)}</p>
            <button
              type="button"
              className="step-button"
              aria-label="Step up"
              onClick={() => update(stepProgressionBy(quiz, 1))}
              disabled={
                busy || progressionPlaceOf(step) >= finalProgressionPlace()
              }
            >
              ›
            </button>
            <CourseBar
              steps={LAST_PROGRESSION_STEP}
              step={step.step}
              drills={PROGRESSION_DRILLS.length}
              drillsAt={drillsAt}
              drill={step.drill}
              fill={towardsMoveOn(step)}
              complete={step.step >= FINAL_PROGRESSION_STEP}
            />
          </div>
        </>
      )}
      {quiz.introduced !== null && step && (
        <p role="status" className="announcement">
          New: {INTRODUCTIONS[quiz.introduced]?.text}
        </p>
      )}
      {quiz.reached !== null && step && (
        <p role="status" className="announcement">
          {quiz.reached === "complete"
            ? "Major complete!"
            : `New: ${DRILL_NEWS[quiz.reached] ?? ""}`}
        </p>
      )}

      <ol
        className="slots"
        aria-label="The progression"
        style={{ "--slots": asked.length } as React.CSSProperties}
      >
        {asked.map((numeral, slot) => {
          if (slot === 0) {
            const className = [
              "slot",
              "given",
              sounding === 0 ? "sounding" : null,
            ]
              .filter(Boolean)
              .join(" ");
            return (
              <li key={slot}>
                {lastResult ? (
                  <button
                    type="button"
                    className={className}
                    onClick={() => void play(slotPlayback(question, 0))}
                    aria-label={`Chord 1, I, given. Play`}
                  >
                    I
                  </button>
                ) : (
                  <span className={className} aria-label="Chord 1: I, given">
                    I
                  </span>
                )}
              </li>
            );
          }
          if (!lastResult) {
            const chosen = entered[slot - 1];
            const current = slot - 1 === entered.length;
            const className = [
              "slot",
              current ? "current" : null,
              sounding === slot ? "sounding" : null,
            ]
              .filter(Boolean)
              .join(" ");
            return (
              <li key={slot}>
                <span
                  className={className}
                  aria-label={`Chord ${slot + 1}: ${chosen ? numeralLabel(chosen) : "not named yet"}`}
                >
                  {chosen ? numeralLabel(chosen) : ""}
                </span>
              </li>
            );
          }
          const mine = lastResult.chosen[slot - 1] ?? numeral;
          const right = lastResult.correct[slot - 1] ?? false;
          const className = [
            "slot",
            right ? "right" : "picked",
            sounding === slot ? "sounding" : null,
          ]
            .filter(Boolean)
            .join(" ");
          return (
            <li key={slot}>
              <button
                type="button"
                className={className}
                onClick={() =>
                  void play(
                    slotPlayback(question, slot, right ? undefined : mine),
                  )
                }
                aria-label={
                  right
                    ? `Chord ${slot + 1}: ${numeralLabel(numeral)}, right. Play`
                    : `Chord ${slot + 1}: you chose ${numeralLabel(mine)}, it was ${numeralLabel(numeral)}. Play both`
                }
              >
                {numeralLabel(mine)}
                <span className="mark" aria-hidden="true">
                  {right ? "✓" : "✗"}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      {lastResult && (
        <p className="slot-answer" aria-hidden="true">
          {asked.map(numeralLabel).join(" – ")}
        </p>
      )}
      {/* Always there, so the page doesn't jump as sounds start and end. */}
      <p role="status" className="now-playing">
        {playingText}
      </p>

      <div className="controls">
        <button
          type="button"
          className={heard ? "tonal" : "filled"}
          onClick={playQuestion}
          data-key="A"
          aria-keyshortcuts="A"
        >
          {heard ? "Replay" : "Play"}
        </button>
        {lastResult && !allRight && (
          <button
            type="button"
            className="tonal"
            onClick={compare}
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

      {status === "loading" && <p role="status">Loading piano…</p>}
      {status === "error" && (
        <p role="alert">
          Couldn't load the piano sounds. Check your connection and try again.
        </p>
      )}

      <div className="answers" role="group" aria-label="Answers">
        {settings.chosen.map((numeral, index) => (
          <button
            key={numeral}
            type="button"
            className="answer"
            onClick={() =>
              lastResult
                ? void play(numeralPlayback(question, numeral))
                : enter(numeral)
            }
            disabled={!heard}
            aria-keyshortcuts={String(index + 1)}
          >
            <span className="answer-label" data-key={String(index + 1)}>
              {numeralLabel(numeral)}
            </span>
          </button>
        ))}
      </div>
      {!lastResult && (
        <p className="hint">
          Listen to the bass: it's the chord's root.
          {entered.length > 0 &&
            entered.length < slotsToAnswer(quiz) &&
            " Backspace takes the last one back."}
        </p>
      )}

      {lastResult && (
        <p role="status" className={allRight ? "correct" : "wrong"}>
          {allRight
            ? `Correct: ${progressionText}.`
            : `Not quite: ${mistakes}. ${progressionText}.`}
        </p>
      )}
      {lastResult && (
        <p className="hint">
          Tap a chord above to hear it after the one before; a numeral below
          plays I, then it.
        </p>
      )}

      <h3>Your stats</h3>
      <p data-testid="totals">
        {total.answered} chords named, {total.correct} right (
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
            {NUMERALS.map((numeral) => (
              <tr key={numeral}>
                <th scope="row">{numeralLabel(numeral)}</th>
                <td>{tallyText(tally[numeral])}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
