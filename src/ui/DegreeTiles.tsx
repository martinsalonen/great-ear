import { semitones, type Degree } from "../core/degrees";
import { degreeKey } from "./shortcuts";
import type { LabelMode } from "./intervalLabels";

import { isWhite } from "./keyboardLayout";
import { degreeText, describeDegree } from "./degreeText";
export function DegreeTiles({
  low,
  degrees,
  mode,
  sounding,
  onPick,
}: {
  low: number;
  degrees: readonly Degree[];
  mode: LabelMode;
  sounding?: Degree;
  onPick: (degree: Degree) => void;
}) {
  return (
    <div
      className="paths"
      role="group"
      aria-label="Resolutions"
      style={
        {
          "--cols": degrees.length,
          "--small":
            degrees.length > 7 ? Math.ceil(degrees.length / 2) : degrees.length,
        } as React.CSSProperties
      }
    >
      {degrees.map((d) => {
        const { name, number } = degreeText(d, mode);
        return (
          <button
            type="button"
            className={sounding === d ? "sounding" : ""}
            key={d}
            data-degree={d}
            data-black={!isWhite(low + semitones(d))}
            aria-keyshortcuts={degreeKey(d)}
            aria-label={
              "Play " +
              describeDegree(d, mode) +
              (d === 1
                ? ""
                : " resolving to " + (mode === "numbers" ? "1" : "Do"))
            }
            onClick={() => onPick(d)}
          >
            {name && <strong>{name}</strong>}
            {number && <span>{number}</span>}
          </button>
        );
      })}
    </div>
  );
}
