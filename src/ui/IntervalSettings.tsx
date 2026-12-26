import { useId, useState, type ReactNode } from "react";
import { Interval as TonalInterval, Note } from "tonal";
import {
  NINTHS,
  OCTAVES,
  SCALES,
  SCALE_INFO,
  SCALE_INTERVALS,
  type DirectionMode,
  type Interval,
  type Octave,
  type Scale,
  type Sound,
} from "../core/intervals";
import {
  MIN_CHOSEN,
  ROTATIONS,
  askedIntervals,
  changeIntervals,
  changeMode,
  changeOctave,
  changeRotation,
  changeScale,
  changeSound,
  setProgressive,
  toggleInterval,
  wholeScale,
  type QuizState,
} from "../core/quiz";
import { intervalNote, type LabelMode } from "./intervalLabels";
import "./IntervalSettings.css";

const ICONS = {
  tick: "m5 12 5 5 9-10",
  melodic: "M2 16a3 3 0 1 0 6 0 3 3 0 1 0-6 0M15 8a3 3 0 1 0 6 0 3 3 0 1 0-6 0",
  harmonic: "M9 17a3 3 0 1 0 6 0 3 3 0 1 0-6 0M9 7a3 3 0 1 0 6 0 3 3 0 1 0-6 0",
};

export function PanelIcon({
  name,
  size = 18,
}: {
  name: keyof typeof ICONS;
  size?: number;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={ICONS[name]} />
    </svg>
  );
}

interface Segment<T> {
  value: T;
  label: ReactNode;
}

/** One choice of a few, as a row of native radio buttons. */
export function Segments<T extends string | number>({
  options,
  value,
  onChange,
  disabled,
}: {
  options: readonly Segment<T>[];
  /** None is on when the value isn't one of the options. */
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  const name = useId();
  return (
    <div className="seg">
      {options.map((option) => (
        <label key={option.value}>
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={option.value === value}
            disabled={disabled}
            onChange={() => onChange(option.value)}
          />
          {option.label}
        </label>
      ))}
    </div>
  );
}

export function Group({
  label,
  aside,
  children,
}: {
  label: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div className="group" role="group" aria-labelledby={id}>
      <div className="label">
        <span id={id}>{label}</span>
        {aside}
      </div>
      {children}
    </div>
  );
}

const PRACTICE: Segment<"progressive" | "free">[] = [
  { value: "progressive", label: "Progressive" },
  { value: "free", label: "Free" },
];

const MAIN_SCALES = (["major", "minor", "chromatic"] as const).map((value) => ({
  value: value as Scale,
  label: SCALE_INFO[value].label,
}));
const MORE_SCALES = SCALES.filter(
  (scale) => !MAIN_SCALES.some(({ value }) => value === scale),
);

const LABELS: Segment<LabelMode>[] = [
  { value: "solfege", label: "Solfège" },
  { value: "numbers", label: "Numbers" },
  { value: "both", label: "Both" },
];

const SOUND: Segment<Sound>[] = (
  [
    ["melodic", "Melodic", "One at a time"],
    ["harmonic", "Harmonic", "Together"],
  ] as const
).map(([value, label, detail]) => ({
  value,
  label: (
    <span className="pair">
      <PanelIcon name={value} size={20} />
      <span>
        {label} <i>{detail}</i>
      </span>
    </span>
  ),
}));

const DIRECTION: Segment<DirectionMode>[] = (
  [
    ["ascending", "↗", "Ascending"],
    ["descending", "↘", "Descending"],
    ["both", "↕", "Both ways"],
  ] as const
).map(([value, arrow, label]) => ({
  value,
  label: (
    <span>
      <span aria-hidden="true">{arrow} </span>
      {label}
    </span>
  ),
}));

const OCTAVE_NAMES: Record<Octave, string> = {
  2: "Low",
  3: "Middle",
  4: "High",
};
const OCTAVE = OCTAVES.map((value) => ({
  value,
  label: `${value} · ${OCTAVE_NAMES[value]}`,
}));

/** "so" for a perfect 5th, whichever note labels the exercise shows. */
function solfege({ name }: Interval) {
  const distance = TonalInterval.semitones(name)!;
  return intervalNote(distance, "solfege", "C", Note.transpose("C", name)).name;
}

function isAccidental({ name }: Interval) {
  return [1, 3, 6, 8, 10].includes(TonalInterval.semitones(name)! % 12);
}

/**
 * Applies the draft's settings to the quiz itself. Trying something and
 * changing it back redraws the draft's question, so the draft isn't used as
 * it is: each step here does nothing where the setting is the same, and the
 * question and its answer stay wherever the new settings allow.
 */
function applyDraft(quiz: QuizState, draft: QuizState): QuizState {
  let state = setProgressive(quiz, draft.progressive);
  state = changeSound(state, draft.sound);
  state = changeScale(state, draft.scale);
  if (draft.progressive) {
    // The course sets the rest, except the direction for later in harmonic.
    return draft.sound === "harmonic" ? changeMode(state, draft.mode) : state;
  }
  state = changeIntervals(state, draft.chosen);
  state = changeMode(state, draft.mode);
  state = changeOctave(state, draft.key.octave);
  return changeRotation(state, draft.rotation);
}

/**
 * The practice settings, inside the panel's dialog. They're a draft until
 * Apply; mount it afresh each time the panel opens.
 */
export function IntervalSettings({
  quiz,
  labels,
  onApply,
}: {
  quiz: QuizState;
  labels: LabelMode;
  onApply: (quiz: QuizState, labels: LabelMode) => void;
}) {
  const [draft, setDraft] = useState(quiz);
  const [draftLabels, setDraftLabels] = useState(labels);
  const [tooFew, setTooFew] = useState(false);

  const { progressive, scale, sound, rotation } = draft;
  const on = askedIntervals(scale, draft.chosen, sound);
  const intervals = SCALE_INTERVALS[scale];
  const octaveMoves = rotation.octave !== "manual";

  function change(state: QuizState) {
    setTooFew(false);
    setDraft(state);
  }

  function tile(interval: Interval) {
    const pressed = on.includes(interval);
    const needed = pressed && on.length <= MIN_CHOSEN;
    const syllable = solfege(interval);
    return (
      <button
        key={interval.name}
        type="button"
        className={isAccidental(interval) ? "accidental" : undefined}
        aria-label={`${interval.label}, ${syllable}`}
        aria-pressed={pressed}
        aria-disabled={needed || undefined}
        onClick={() =>
          needed
            ? setTooFew(true)
            : change(toggleInterval(draft, interval.name))
        }
      >
        {pressed && <PanelIcon name="tick" />}
        <span>{interval.short}</span>
        <small>{syllable}</small>
      </button>
    );
  }

  return (
    <>
      <div className="scroll">
        <PracticeOptions
          progressive={progressive}
          onChange={(value) =>
            change(setProgressive(draft, value === "progressive"))
          }
        />

        <Group
          label="Intervals"
          aside={
            <button
              type="button"
              className="textlink"
              onClick={() =>
                change(changeIntervals(draft, wholeScale(scale, draft.chosen)))
              }
            >
              Select all
            </button>
          }
        >
          <div
            className={intervals.length > 7 ? "picker tworows" : "picker"}
            style={
              intervals.length < 7
                ? {
                    gridTemplateColumns: `repeat(${intervals.length}, minmax(0, 1fr))`,
                  }
                : undefined
            }
          >
            {intervals.map(tile)}
          </div>
          <p className="note compact">
            {progressive
              ? "Custom intervals, direction, octave or timing switch you to Free practice."
              : "Tap a key to add or remove that interval."}
          </p>
        </Group>

        {!progressive && sound === "melodic" && (
          <Group
            label="9ths"
            aside={<span className="note">An octave plus a 2nd</span>}
          >
            <div className="picker ninths">{NINTHS.map(tile)}</div>
          </Group>
        )}

        <Group
          label="Scale"
          aside={
            <select
              className="more-scales"
              aria-label="More scales"
              value={MORE_SCALES.includes(scale) ? scale : ""}
              onChange={(event) => {
                const more = MORE_SCALES.find((s) => s === event.target.value);
                if (more) change(changeScale(draft, more));
              }}
            >
              <option value="" disabled hidden>
                More
              </option>
              {MORE_SCALES.map((value) => (
                <option key={value} value={value}>
                  {SCALE_INFO[value].label}
                </option>
              ))}
            </select>
          }
        >
          <Segments
            options={MAIN_SCALES}
            value={scale}
            onChange={(value) => change(changeScale(draft, value))}
          />
        </Group>

        <NoteLabelOptions mode={draftLabels} onChange={setDraftLabels} />
        <Group label="Sound">
          <Segments
            options={SOUND}
            value={sound}
            onChange={(value) => change(changeSound(draft, value))}
          />
        </Group>

        {/* Notes played together don't go up or down. */}
        {sound === "melodic" && (
          <Group label="Direction">
            <Segments
              options={DIRECTION}
              value={draft.mode}
              onChange={(value) => change(changeMode(draft, value))}
            />
          </Group>
        )}

        <Group
          label="Octave"
          aside={
            octaveMoves && <span className="note">Changes automatically</span>
          }
        >
          <Segments
            options={OCTAVE}
            value={draft.key.octave}
            onChange={(value) => change(changeOctave(draft, value))}
            disabled={octaveMoves}
          />
        </Group>

        <details>
          <summary className="more">Automatic changes</summary>
          {(["root", "octave"] as const).map((what) => (
            <label key={what} className="line">
              {what === "root" ? "Reference note" : "Octave"}
              <select
                value={String(rotation[what])}
                onChange={(event) => {
                  const every = ROTATIONS.find(
                    (r) => String(r) === event.target.value,
                  );
                  if (every !== undefined) {
                    change(changeRotation(draft, { [what]: every }));
                  }
                }}
              >
                {ROTATIONS.map((r) => (
                  <option key={r} value={String(r)}>
                    {r === "manual"
                      ? "Never"
                      : r === 1
                        ? "Every question"
                        : `Every ${r} questions`}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </details>
      </div>

      <div className="bottom">
        {/* Always there, so screen readers announce what appears in it. */}
        <p className="note" role="status">
          {tooFew && `Keep at least ${MIN_CHOSEN} intervals. `}
          {quiz.progressive &&
            !progressive &&
            "Switching to Free practice. Your course progress is kept."}
        </p>
        <button
          type="button"
          className="primary"
          onClick={() => onApply(applyDraft(quiz, draft), draftLabels)}
        >
          Apply changes
          <PanelIcon name="tick" />
        </button>
      </div>
    </>
  );
}

export function NoteLabelOptions({
  mode,
  onChange,
}: {
  mode: LabelMode;
  onChange: (mode: LabelMode) => void;
}) {
  return (
    <Group label="Exercise note labels">
      <Segments options={LABELS} value={mode} onChange={onChange} />
    </Group>
  );
}
export function PracticeOptions({
  progressive,
  onChange,
}: {
  progressive: boolean;
  onChange: (mode: "progressive" | "free") => void;
}) {
  return (
    <Group label="Practice">
      <Segments
        options={PRACTICE}
        value={progressive ? "progressive" : "free"}
        onChange={onChange}
      />
    </Group>
  );
}
