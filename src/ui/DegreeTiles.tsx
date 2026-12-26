import type { Degree } from "../core/degrees";
import { degreeKey } from "./shortcuts";
import type { LabelMode } from "./intervalLabels";
import { degreeText, describeDegree } from "./degreeText";
import { AnswerTile } from "./Exercise";

export function DegreeTiles({
  degrees,
  mode,
  sounding,
  onPick,
  result,
  disabled,
}: {
  degrees: readonly Degree[];
  mode: LabelMode;
  sounding?: Degree;
  onPick: (d: Degree) => void;
  result: { asked: Degree; chosen: Degree } | null;
  disabled: boolean;
}) {
  const size = degrees.length;
  const cols = size <= 4 ? size : size <= 6 || size === 9 ? 3 : 4;
  return (
    <div className="page-intervals answer-block">
      <div className="practice-choices">
        <div
          className="answers named interval-names ear-grid"
          style={{ "--columns": cols } as React.CSSProperties}
          role="group"
          aria-label={result ? "Resolutions" : "Answers"}
        >
          {degrees.map((d) => {
            const { name, number } = degreeText(d, mode);
            return (
              <AnswerTile<Degree>
                key={d}
                value={d}
                result={result}
                shortcut={degreeKey(d)}
                disabled={disabled}
                keepFocus
                playDescription={
                  d === 1
                    ? `Play ${describeDegree(d, mode)}`
                    : `Play ${describeDegree(d, mode)} resolving to ${mode === "numbers" ? "1" : "Do"}`
                }
                onPick={onPick}
                sounding={sounding === d}
              >
                {name && <span>{name}</span>}
                {number && (
                  <span className={name ? "degree-figure" : ""}>{number}</span>
                )}
              </AnswerTile>
            );
          })}
        </div>
      </div>
    </div>
  );
}
