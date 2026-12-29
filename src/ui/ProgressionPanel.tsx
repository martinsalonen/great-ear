import { useState } from "react";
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
  lastProgressionStep,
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
  progressionTotals,
  resetProgressionTally,
  setProgressionProgressive,
  stepProgressionBy,
  tallyOf,
  toggleNumeral,
  type ProgressionQuizState,
  type ProgressionTally,
} from "../core/progressionQuiz";
import {
  HOME,
  LENGTHS,
  LEVEL_NUMERALS,
  MODE_NUMERALS,
  numeralLabel,
  numeralName,
  type Mode,
  type ProgressionLevel,
} from "../core/progressions";
import { ROTATIONS, type Rotation } from "../core/quiz";
import { accuracy } from "../core/stats";
import { Course, CourseBar, CourseNext, Segmented } from "./course";

import { IntervalDialog, type Panel } from "./IntervalDialog";
import { stepText, LEVEL_LABELS } from "./progressionStep";
const CARD_GUIDE =
  "Major chords have uppercase numerals and outlined shapes. Minor chords have lowercase numerals and filled shapes.";

const PRACTICE_OPTIONS: { value: "free" | "progressive"; label: string }[] = [
  { value: "free", label: "Free" },
  { value: "progressive", label: "Progressive" },
];

const MODE_OPTIONS: { value: Mode; label: string }[] = [
  { value: "major", label: "Major" },
  { value: "minor", label: "Minor" },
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

// Trying a different key in the draft clears the answer. Apply the final
// choices once, keeping the course and saved Free choices on a round trip.
function applyDraft(
  current: ProgressionQuizState,
  draft: ProgressionQuizState,
) {
  if (draft.progressive) return current.progressive ? current : draft;
  const a = current.freeSettings,
    b = draft.settings;
  if (
    a.mode === b.mode &&
    a.length === b.length &&
    a.keyRotation === b.keyRotation &&
    a.chords.major.join() === b.chords.major.join() &&
    a.chords.minor.join() === b.chords.minor.join()
  )
    return setProgressionProgressive(current, false);
  // Only Borrowed must leave the course before Free settings can apply.
  // Switching via an unrelated saved key would discard a graded answer.
  if (currentProgressionLevel(current) === "borrowed") return draft;
  return changeProgressionSettings(current, b);
}

export function ProgressionPanel({
  panel,
  current,
  apply,
  onClose,
  busy,
}: {
  panel: Panel;
  current: ProgressionQuizState;
  apply: (state: ProgressionQuizState) => void;
  onClose: () => void;
  busy: boolean;
}) {
  const [draft, setDraft] = useState(current);
  const [confirmingReset, setConfirmingReset] = useState(false);
  const editing = panel === "settings";
  const quiz = editing ? draft : current;
  const update = editing ? setDraft : apply;
  const { settings, tally } = quiz;
  const level = currentProgressionLevel(quiz);
  const step = currentProgressionStep(quiz);
  const chosen = chosenOf(settings);
  const { mode } = settings;
  const group = level ?? mode;
  const total = progressionTotals(tally, group);
  // Choices greyed out because the chords left couldn't make a progression.
  const someBlocked =
    !quiz.progressive &&
    (MODE_NUMERALS[mode].some(
      (n) => n !== HOME[mode] && !canToggle(settings, n),
    ) ||
      LENGTHS.some((length) => !canUseLength(settings, length)));

  return (
    <IntervalDialog
      exercise="Chord progressions"
      panel={panel}
      onClose={onClose}
    >
      <div className="scroll">
        {editing ? (
          <>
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
                {CARD_GUIDE} I is home. A flat lowers the root by a semitone.
                After a mistake, Compare plays your answer and then the
                progression. Switch to Free to choose your own chords.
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
                            onChange={() =>
                              update(toggleNumeral(quiz, numeral))
                            }
                          />
                          {numeralLabel(numeral)}
                        </label>
                      );
                    })}
                  </div>
                  <p className="segmented-hint">
                    {CARD_GUIDE}{" "}
                    {mode === "major"
                      ? "A thick ring and ° mark a diminished chord. The progression starts on I."
                      : "A flat (♭) lowers the root by a semitone from the major scale. The progression starts on i."}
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
                      Greyed out: with those chords, a progression that long
                      would have a chord you could name without listening.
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
          </>
        ) : panel === "course" ? (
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
        ) : (
          <>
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
                  Reset your chord-progression stats on this device? This can't
                  be undone.
                </p>
                <button
                  type="button"
                  className="filled"
                  onClick={() => {
                    apply(resetProgressionTally(quiz));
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
          </>
        )}
      </div>
      <div className="bottom">
        <button
          className="primary"
          onClick={() => {
            if (editing) {
              const next = applyDraft(current, draft);
              if (next !== current) apply(next);
            }
            onClose();
          }}
        >
          {editing ? "Apply changes" : "Done"}
        </button>
      </div>
    </IntervalDialog>
  );
}
