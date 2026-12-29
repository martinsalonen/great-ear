import { useState } from "react";
import {
  CHORD_DRILLS,
  CHORD_LEVELS,
  chordPlaceOf,
  finalChordPlace,
  finalChordStep,
  lastChordStep,
  newestAt,
  nextChordLevel,
  previousChordLevel,
  towardsMoveOn,
  type ChordLevel,
  type ChordStepProgress,
} from "../core/chordProgress";
import {
  changeChordGroup,
  changeChordSettings,
  chordTotals,
  currentChordLevel,
  currentChordStep,
  resetChordTally,
  setChordProgressive,
  stepChordBy,
  toggleChord,
  toggleInversion,
  MIN_CHORDS,
  type ChordQuizState,
  type ChordTally,
} from "../core/chordQuiz";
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
  type ChordSound,
} from "../core/chords";
import {
  NEWEST_ANSWERS,
  RIGHT_POINTS,
  TO_MOVE_UP,
  WRONG_POINTS,
} from "../core/progress";
import { ROTATIONS, type Rotation } from "../core/quiz";
import { accuracy } from "../core/stats";

import { Course, CourseBar, CourseNext, Segmented } from "./course";
import { savePreference } from "./storage";

import { IntervalDialog, type Panel } from "./IntervalDialog";
import { type LabelMode } from "./intervalLabels";
import { stepText } from "./chordStep";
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

/** And as the next round (`CourseNext`). */
const NEXT_ROUNDS = ["", "notes together", "inversions", "every octave"];

function tallyText({ answered, correct }: ChordTally): string {
  if (!answered) return "–";
  return `${correct} of ${answered} (${accuracy(correct, answered)}%)`;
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

// Trying a group in the draft throws away feedback. Apply only the final
// choices to the original question unless the group really did change.
function applyDraft(current: ChordQuizState, draft: ChordQuizState) {
  const {
    group,
    chosen,
    sound,
    inversions,
    octave,
    octaveRotation,
    rootRotation,
  } = draft.settings;
  if (group !== current.settings.group) return draft;
  let state = setChordProgressive(current, draft.progressive);
  if (draft.progressive) return state;

  // Add before removing so a two-chord selection can be replaced.
  for (const q of chosen) {
    if (!state.settings.chosen.includes(q)) state = toggleChord(state, q);
  }
  for (const q of state.settings.chosen) {
    if (!chosen.includes(q)) state = toggleChord(state, q);
  }
  const old = state.settings;
  if (
    sound === old.sound &&
    inversions.join() === old.inversions.join() &&
    octave === old.octave &&
    octaveRotation === old.octaveRotation &&
    rootRotation === old.rootRotation
  )
    return state;
  return changeChordSettings(state, {
    sound,
    inversions,
    octaveRotation,
    rootRotation,
    ...(octave !== old.octave && { octave }),
  });
}

export function ChordPanel({
  panel,
  current,
  labels,
  apply,
  setLabels,
  onClose,
}: {
  panel: Panel;
  current: ChordQuizState;
  labels: LabelMode;
  apply: (state: ChordQuizState) => void;
  setLabels: (v: LabelMode) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(current);
  const [mode, setMode] = useState(labels);
  const [confirmingReset, setConfirmingReset] = useState(false);
  const editing = panel === "settings";
  const quiz = editing ? draft : current;
  const update = editing ? setDraft : apply;
  const { settings, tally } = quiz;
  const step = currentChordStep(quiz),
    level = currentChordLevel(quiz);
  const total = chordTotals(tally);
  const more = MORE_GROUPS.includes(settings.group);
  // The 3rd inversion only where a four-note chord is asked.
  const sizes = Math.max(
    ...settings.chosen.map((q) => qualityIntervals(q).length),
  );
  const rootedOnly = settings.group === "sus";
  const inversionNotes =
    sizes === 3
      ? "3rd or 5th"
      : settings.group === "sixths"
        ? "3rd, 5th or 6th"
        : "3rd, 5th or 7th";

  return (
    <IntervalDialog exercise="Chords" panel={panel} onClose={onClose}>
      <div className="scroll ch-preferences">
        {panel === "settings" ? (
          <>
            <Segmented
              legend="Note labels"
              name="chord-labels"
              options={[
                { value: "solfege", label: "Solfège" },
                { value: "numbers", label: "Numbers" },
                { value: "both", label: "Both" },
              ]}
              value={mode}
              disabled={false}
              onChange={(v: LabelMode) => {
                setMode(v);
              }}
            />
            <Segmented
              legend="Practice"
              name="chord-practice"
              options={PRACTICE_OPTIONS}
              value={quiz.progressive ? "progressive" : "free"}
              onChange={(value) =>
                update(setChordProgressive(quiz, value === "progressive"))
              }
              disabled={false}
              hint={
                quiz.progressive
                  ? `Starts with major and minor and adds the next chord as you earn points: ${RIGHT_POINTS} for each right answer, minus ${WRONG_POINTS} for each wrong one, ${TO_MOVE_UP} to move on. Each step goes from broken chords to chords together, then inversions, then changing octaves, with each new chord needing ${NEWEST_ANSWERS} right in each. Levels: Triads, then Sevenths.`
                  : undefined
              }
            />

            <fieldset className="segmented scale-control">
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
                <label
                  className={more ? "segment-menu chosen" : "segment-menu"}
                >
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
              <div
                className="interval-chips"
                role="group"
                aria-label="Practise"
              >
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
                        disabled={
                          checked && settings.chosen.length <= MIN_CHORDS
                        }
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
              disabled={false}
            />

            <fieldset className="segmented">
              <legend>Inversions</legend>
              <div
                className="interval-chips"
                role="group"
                aria-label="Inversions"
              >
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
                          rootedOnly ||
                          (checked && settings.inversions.length <= 1)
                        }
                        onChange={() =>
                          update(toggleInversion(quiz, inversion))
                        }
                      />
                      {INVERSION_LABELS[inversion]}
                    </label>
                  );
                })}
              </div>
              <p className="segmented-hint">
                {rootedOnly
                  ? "Suspended chords are always played in root position, with their root lowest: turned over, one is the other from another root."
                  : `In root position, the root is the lowest note. An inversion puts the ${inversionNotes} lowest instead. It's the same chord with a different sound.`}
              </p>
            </fieldset>

            <div className="settings-row">
              {settings.octaveRotation === "manual" && (
                <fieldset className="key-picker">
                  <legend>Range</legend>
                  <label>
                    Octave
                    <select
                      value={settings.octave}
                      onChange={(event) => {
                        const octave = CHORD_OCTAVES.find(
                          (o) => o === Number(event.target.value),
                        );
                        if (octave)
                          update(changeChordSettings(quiz, { octave }));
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
              <fieldset className="key-picker">
                <legend>Change automatically</legend>
                {(["rootRotation", "octaveRotation"] as const).map((what) => (
                  <label key={what}>
                    {what === "rootRotation"
                      ? "Root changes"
                      : "Octave changes"}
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
          </>
        ) : panel === "course" ? (
          <>
            <Course
              progressive={quiz.progressive}
              onResume={() => update(setChordProgressive(quiz, true))}
              disabled={false}
            >
              {level && step && (
                <>
                  <p className="level-line">
                    Level {level === "triads" ? 1 : 2} of 2 ·{" "}
                    {GROUP_LABELS[level]}
                  </p>
                  <div className="step-line">
                    <button
                      type="button"
                      className="step-button"
                      aria-label="Step down"
                      onClick={() => update(stepChordBy(quiz, -1))}
                      disabled={
                        chordPlaceOf(step, level) <= 1 &&
                        !previousChordLevel(level)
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
                        chordPlaceOf(step, level) >= finalChordPlace(level) &&
                        !nextChordLevel(level)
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

            {level && step && (
              <>
                <h3>{GROUP_LABELS[level]}</h3>
                <p className="note">
                  {settings.chosen
                    .map((q) => QUALITY_INFO[q].label)
                    .join(" · ")}
                </p>
                <p>
                  Earn {TO_MOVE_UP} points and get each new chord right{" "}
                  {NEWEST_ANSWERS} times. Correct answers add one point.
                  Mistakes cost three.
                </p>
              </>
            )}
            <h3>Try a different set</h3>
            <div className="ch-preset">
              {CHORD_GROUPS.map((g) => (
                <button
                  key={g}
                  onClick={() => {
                    let s = changeChordGroup(
                      setChordProgressive(quiz, false),
                      g,
                    );
                    for (const q of GROUP_QUALITIES[g])
                      if (!s.settings.chosen.includes(q)) s = toggleChord(s, q);
                    update(s);
                    onClose();
                  }}
                >
                  {GROUP_LABELS[g]}{" "}
                  <small>{GROUP_QUALITIES[g].length} choices ›</small>
                </button>
              ))}
            </div>
          </>
        ) : (
          <>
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
                  Reset your chord stats on this device? This can't be undone.
                </p>
                <button
                  type="button"
                  className="filled"
                  onClick={() => {
                    apply(resetChordTally(quiz));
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
          </>
        )}
      </div>
      <div className="bottom">
        <button
          className="primary"
          onClick={() => {
            if (editing) {
              if (mode !== labels) {
                savePreference("note-labels", mode);
                setLabels(mode);
              }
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
