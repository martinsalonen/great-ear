import { Fragment, useRef, type ReactNode } from "react";

/**
 * Parts of the progressive-practice screen that the exercises share (#156).
 */

/**
 * The course's place on an exercise's page: where you are in it, or in free
 * practice a button back to it. The place itself is always there, so it can
 * take the keyboard's focus when the button goes.
 */
export function Course({
  progressive,
  onResume,
  disabled,
  children,
}: { children: ReactNode } & (
  | { progressive: true; onResume?: never; disabled?: never }
  | { progressive: boolean; onResume: () => void; disabled: boolean }
)) {
  const place = useRef<HTMLDivElement>(null);
  return (
    <div
      ref={place}
      className="course"
      role="group"
      aria-label="Course"
      tabIndex={-1}
    >
      {progressive ? (
        children
      ) : (
        <p className="free-practice">
          Free practice{" "}
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              place.current?.focus();
              onResume();
            }}
          >
            Resume course
          </button>
        </p>
      )}
    </div>
  );
}

/**
 * What the course brings next (#14): the step's next round, and what the
 * next step adds or, after the last step, which level follows. A missing
 * part is null. The level, step and result lines announce changes as they
 * happen, so these upcoming rounds stay outside the live regions.
 */
export function CourseNext({
  round,
  step,
  level,
}: {
  round: string | null;
  /** A review step exists but adds no new material. */
  step: { number: number; adds: string | null } | null;
  /** `number` is null where the course's levels have none. */
  level: { number: number | null; name: string } | null;
}) {
  const ahead: string[] = [];
  if (round !== null) ahead.push(`Next round: ${round}`);
  if (step) {
    const label = round === null ? "Next: step" : "Step";
    const detail = step.adds === null ? "is a review" : "adds " + step.adds;
    ahead.push(`${label} ${step.number} ${detail}`);
  } else if (level) {
    if (level.number === null) {
      ahead.push(round === null ? `Next: ${level.name}` : `Then ${level.name}`);
    } else {
      ahead.push(
        round === null
          ? `Next: level ${level.number}, ${level.name}`
          : `Level ${level.number}: ${level.name}`,
      );
    }
  }
  return (
    <div className="course-next">
      {ahead.map((line) => (
        <p key={line}>{line}</p>
      ))}
    </div>
  );
}

/**
 * Keep both live regions mounted. Before an answer only the course news
 * is live. With an answer, announce any news as part of the same result.
 * Clearing the result at Next lets identical answers be announced again.
 */
export function ResultSlot({
  correct,
  news,
  instructions,
  prompt,
  levelChange = false,
  children,
}: {
  correct: boolean | undefined;
  news: (string | null)[];
  instructions: ReactNode;
  /** After the first play, give the question a short label when there's no course news. */
  prompt?: string;
  levelChange?: boolean;
  children: ReactNode;
}) {
  const answered = correct !== undefined;
  const announcements = news
    .filter((line) => line !== null)
    .map((line) => (
      <Fragment key={line}>
        {answered && " "}
        <span className="announcement">{line}</span>
        {!answered && " "}
      </Fragment>
    ));
  return (
    <div className={levelChange ? "result-slot level-change" : "result-slot"}>
      <p className={answered ? "intro" : "intro prompt"}>
        <span role="status" aria-atomic="true">
          {!answered && announcements}
        </span>
        {!answered && (instructions || (announcements.length === 0 && prompt))}
      </p>
      <p
        role="status"
        aria-atomic="true"
        className={!answered ? undefined : correct ? "correct" : "wrong"}
      >
        {answered && children}
        {answered && announcements}
      </p>
    </div>
  );
}

/**
 * A segmented control: a row of joined buttons, one of them chosen. They're
 * real radio buttons underneath, so keyboards and screen readers treat them
 * as such. The chosen one is bold and outlined as well as tinted, so it
 * doesn't rely on colour alone.
 */
export function Segmented<T extends string>({
  legend,
  name,
  options,
  value,
  onChange,
  disabled,
  hint,
}: {
  legend: string;
  name: string;
  /** `detail`, if given, explains the option in a smaller second line. */
  options: readonly { value: T; label: string; detail?: string }[];
  value: T;
  onChange: (value: T) => void;
  disabled: boolean;
  hint?: string;
}) {
  return (
    <fieldset className="segmented" disabled={disabled}>
      <legend>{legend}</legend>
      <div className="segments">
        {options.map((option) => (
          <label key={option.value}>
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
            />
            {option.detail ? (
              <span className="segment-label">
                {option.label}
                <span className="segment-detail">{option.detail}</span>
              </span>
            ) : (
              option.label
            )}
          </label>
        ))}
      </div>
      {hint && <p className="segmented-hint">{hint}</p>}
    </fieldset>
  );
}

/**
 * A level's ladder as a bar (#137): passed steps as full dots on the
 * left, the current step opened into its drills, later steps as empty dots
 * on the right. Moving on to another step folds one shut and opens the
 * next, which CSS animates. Passed drills are full; the current one fills
 * by `fill`, from 0 to 1. Complete opens every step, full. The step line
 * says the same in words, so screen readers skip the bar.
 */
export function CourseBar({
  steps,
  step,
  drills,
  drillsAt,
  drill,
  fill,
  complete,
}: {
  /** How many steps the level has. */
  steps: number;
  /** The current step, from 1. */
  step: number;
  /** How many drills each step has. */
  drills: number;
  /** A step's drills, where steps differ (#164's last step has one more). */
  drillsAt?: (step: number) => number;
  /** The current drill, from 0. */
  drill: number;
  /** How far the current drill is towards moving on, 0 to 1. */
  fill: number;
  complete: boolean;
}) {
  return (
    <div className="ladder-bar" aria-hidden="true" data-testid="ladder-bar">
      {Array.from({ length: steps }, (_, i) => i + 1).map((at) => {
        const current = !complete && at === step;
        const passed = complete || at < step;
        return (
          <span
            key={at}
            className={["step", current || complete ? "open" : "dot"].join(" ")}
          >
            {Array.from({ length: drillsAt?.(at) ?? drills }, (_, d) => {
              const filled =
                passed || (current && d < drill)
                  ? 1
                  : current && d === drill
                    ? fill
                    : 0;
              return (
                <span
                  key={d}
                  className={[
                    "drill",
                    current && d === drill ? "current" : null,
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  <span
                    className="fill"
                    style={{ width: `${filled * 100}%` }}
                  />
                </span>
              );
            })}
          </span>
        );
      })}
    </div>
  );
}
