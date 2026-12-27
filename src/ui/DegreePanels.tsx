import { CourseNext } from "./course";
import { useState } from "react";
import {
  CADENCE_WHEN,
  changeDegreeSettings,
  changeScale,
  currentLevel,
  currentStep,
  degreeTotals,
  resetDegreeTally,
  setDegreeProgressive,
  stepDegreeBy,
  toggleDegree,
  type CadenceWhen,
  type DegreeQuizState,
  type DegreeTally,
} from "../core/degreeQuiz";
import {
  DEGREE_LEVELS,
  degreeLevelNumber,
  degreePlaceOf,
  finalDegreePlace,
  finalDegreeStep,
  lastDegreeStep,
  newestAt,
  newestStillNeeded,
  nextDegreeLevel,
  previousDegreeLevel,
  type DegreeLevel,
  type DegreeStepProgress,
} from "../core/degreeProgress";
import {
  DEGREE_SCALES,
  MIN_DEGREES,
  REGISTERS,
  SCALE_DEGREES,
  STAT_DEGREES,
  degreeLabel,
  scaleLabel,
  statDegree,
  statLabel,
  type DegreeScale,
  type Register,
} from "../core/degrees";
import { NEWEST_ANSWERS, TO_MOVE_UP } from "../core/progress";
import { ROTATIONS, type Rotation } from "../core/quiz";
import { accuracy } from "../core/stats";
import { IntervalDialog, type Panel } from "./IntervalDialog";
import {
  Group,
  Segments,
  NoteLabelOptions,
  PracticeOptions,
} from "./IntervalSettings";
import { loadPreference } from "./storage";
import type { LabelMode } from "./intervalLabels";
import { describeDegree } from "./degreeText";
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

function tallyText({ answered, correct }: DegreeTally): string {
  if (!answered) return "–";
  return `${correct} of ${answered} (${accuracy(correct, answered)}%)`;
}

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
function completeText(level: DegreeLevel): string {
  return `${scaleLabel(level)} complete`;
}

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

function resume(quiz: DegreeQuizState) {
  const last = loadPreference("degrees-last-course");
  const level = DEGREE_LEVELS.find((l) => l === last);
  return setDegreeProgressive(level ? changeScale(quiz, level) : quiz, true);
}
// A draft may have crossed scales or left the course and come back.
// Apply only the final choices. In particular, keep the current question,
// the pending level change and the introduction earned on the last answer.
function applySettings(original: DegreeQuizState, draft: DegreeQuizState) {
  const {
    cadence,
    resolution,
    scale,
    degrees,
    keyRotation,
    octaveRotation,
    octave,
  } = draft.settings;
  let state = changeDegreeSettings(original, { cadence, resolution });
  if (draft.progressive) return state.progressive ? state : resume(state);
  state = changeScale(setDegreeProgressive(state, false), scale);
  state = changeDegreeSettings(state, {
    keyRotation,
    octaveRotation,
    ...(octave !== state.settings.octave && { octave }),
  });
  // Add before removing so a two-degree selection can be replaced.
  for (const d of degrees) {
    if (!state.settings.degrees.includes(d)) state = toggleDegree(state, d);
  }
  for (const d of state.settings.degrees) {
    if (!degrees.includes(d)) state = toggleDegree(state, d);
  }
  return state;
}

export function DegreePanels({
  panel,
  quiz: original,
  score,
  mode,
  onClose,
  onChange,
  onMode,
}: {
  panel: Panel;
  quiz: DegreeQuizState;
  score: { right: number; total: number };
  mode: LabelMode;
  onClose: () => void;
  onChange: (quiz: DegreeQuizState) => void;
  onMode: (mode: LabelMode) => void;
}) {
  const [quiz, setQuiz] = useState(() =>
    panel === "course" && !original.progressive ? resume(original) : original,
  );
  const [labels, setLabels] = useState(mode);
  const [confirmingReset, setConfirmingReset] = useState(false);
  const { settings, tally } = quiz;
  const total = degreeTotals(tally);
  const askedRows = settings.degrees.map(statDegree);
  const level = currentLevel(quiz),
    step = currentStep(quiz);
  const scales = DEGREE_LEVELS.map((value) => ({
    value: value as DegreeScale,
    label: scaleLabel(value),
  }));
  const more = DEGREE_SCALES.filter(
    (s) => !scales.some((item) => item.value === s),
  );
  function apply() {
    if (panel !== "stats") {
      onChange(panel === "settings" ? applySettings(original, quiz) : quiz);
      onMode(labels);
    }
    onClose();
  }
  return (
    <IntervalDialog panel={panel} exercise="Scale degrees" onClose={onClose}>
      <div className="scroll degree-options">
        {panel === "settings" && (
          <>
            <PracticeOptions
              progressive={quiz.progressive}
              onChange={(v) =>
                setQuiz(
                  v === "free"
                    ? setDegreeProgressive(quiz, false)
                    : resume(quiz),
                )
              }
            />
            <NoteLabelOptions mode={labels} onChange={setLabels} />
            {quiz.progressive ? (
              <p className="note compact">
                The course chooses the degrees, key changes and octave. Switch
                to Free to choose them yourself.
              </p>
            ) : (
              <>
                <Group
                  label="Scale"
                  aside={
                    <select
                      aria-label="More scales"
                      value={
                        more.includes(settings.scale) ? settings.scale : ""
                      }
                      onChange={(e) => {
                        const scale = more.find((s) => s === e.target.value);
                        if (scale) setQuiz(changeScale(quiz, scale));
                      }}
                    >
                      <option value="" disabled hidden>
                        More
                      </option>
                      {more.map((s) => (
                        <option key={s} value={s}>
                          {scaleLabel(s)}
                        </option>
                      ))}
                    </select>
                  }
                >
                  <Segments
                    options={scales}
                    value={settings.scale}
                    onChange={(s) => setQuiz(changeScale(quiz, s))}
                  />
                </Group>
                <Group label="Practise">
                  <div className="degree-picker">
                    {SCALE_DEGREES[settings.scale].map((d) => {
                      const checked = settings.degrees.includes(d);
                      return (
                        <button
                          type="button"
                          key={d}
                          aria-pressed={checked}
                          disabled={
                            checked && settings.degrees.length <= MIN_DEGREES
                          }
                          onClick={() => setQuiz(toggleDegree(quiz, d))}
                        >
                          {describeDegree(d, labels)}
                        </button>
                      );
                    })}
                  </div>
                  <p className="note compact">
                    Choose at least two degrees. Your course progress is kept.
                  </p>
                </Group>
              </>
            )}
            <div className="settings-row">
              <fieldset className="key-picker">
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
                {!quiz.progressive && (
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
                )}
              </fieldset>

              {!quiz.progressive && (
                <fieldset className="key-picker">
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
                        const octaveRotation = parseRotation(
                          event.target.value,
                        );
                        if (octaveRotation !== undefined) {
                          setQuiz(
                            changeDegreeSettings(quiz, { octaveRotation }),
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
              )}

              <fieldset className="key-picker">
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
                  Play the path to {labels === "numbers" ? "1" : "Do"} after a
                  right answer
                </label>
              </fieldset>
            </div>
          </>
        )}
        {panel === "course" && level && step && (
          <>
            <p className="note">
              Start with Do, Mi and So. Earn {TO_MOVE_UP} points each round,
              including {NEWEST_ANSWERS} correct answers on each new degree.
              Practise in the middle, low, high and mixed octaves.
            </p>
            <Group label="Level">
              <Segments
                value={level}
                options={DEGREE_LEVELS.map((value) => ({
                  value,
                  label: scaleLabel(value),
                }))}
                onChange={(l) =>
                  setQuiz(setDegreeProgressive(changeScale(quiz, l), true))
                }
              />
            </Group>
            <section className="viewstep" aria-label="Selected step">
              <div className="align">
                <h3>{scaleLabel(level)}</h3>
                <div className="step-buttons">
                  <button
                    type="button"
                    disabled={
                      degreePlaceOf(step, level) <= 1 &&
                      !previousDegreeLevel(level)
                    }
                    aria-label="Step down"
                    onClick={() => setQuiz(stepDegreeBy(quiz, -1))}
                  >
                    ‹
                  </button>
                  <button
                    type="button"
                    disabled={
                      degreePlaceOf(step, level) >= finalDegreePlace(level) &&
                      !nextDegreeLevel(level)
                    }
                    aria-label="Step up"
                    onClick={() => setQuiz(stepDegreeBy(quiz, 1))}
                  >
                    ›
                  </button>
                </div>
              </div>
              <p role="status">{stepText(level, step)}</p>
              <div className="bar" aria-hidden="true">
                {Array.from({ length: TO_MOVE_UP }, (_, i) => (
                  <i key={i} className={i < step.points ? "done" : undefined} />
                ))}
              </div>
              <p className="note">
                {settings.degrees
                  .map((d) => describeDegree(d, mode))
                  .join(", ")}
              </p>
              <CourseNext {...nextUp(level, step)} />
            </section>
            {original.progress !== quiz.progress && (
              <p className="note compact">
                Changing rounds starts the selected round at zero points.
              </p>
            )}
          </>
        )}
        {panel === "stats" && (
          <>
            <h3>This session</h3>
            <p>
              {score.right} of {score.total} correct
            </p>
            <h3>All time</h3>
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
                  Reset your scale-degree stats on this device? This can't be
                  undone.
                </p>
                <button
                  type="button"
                  className="filled"
                  onClick={() => {
                    const reset = resetDegreeTally(quiz);
                    setQuiz(reset);
                    onChange(reset);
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
                    (degree) =>
                      askedRows.includes(degree) || tally[degree].answered,
                  ).map((degree) => (
                    <tr key={degree}>
                      <th scope="row">{statLabel(degree)}</th>
                      <td>{tallyText(tally[degree])}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
      <div className="bottom">
        <button type="button" className="primary" onClick={apply}>
          {panel === "stats"
            ? "Done"
            : panel === "settings"
              ? "Apply changes"
              : original.progressive
                ? "Practise this round"
                : "Resume course"}
        </button>
      </div>
    </IntervalDialog>
  );
}
