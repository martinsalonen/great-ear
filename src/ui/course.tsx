/**
 * Parts of the progressive-practice screen that the interval and
 * scale-degree pages share (#156).
 */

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
