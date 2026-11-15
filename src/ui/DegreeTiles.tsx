/**
 * The scale-degree exercise's answers as tiles, up to four in a row: each
 * degree's number over its syllable. After an answer every tile shows a
 * play icon, as tapping one plays that degree's path to do.
 */

import { DEGREE_INFO, type Degree } from "../core/degrees";
import { answerColumns } from "./answerLayout";
import { PlayIcon } from "./PlayIcon";
import { degreeKey } from "./shortcuts";

export function DegreeTiles({
  degrees,
  disabled,
  result,
  sounding,
  onPick,
}: {
  /** The degrees asked, in the order their tiles come. */
  degrees: readonly Degree[];
  /** The answers wait until the question has been heard. */
  disabled: boolean;
  /** Once answered: the degree asked and the one chosen. */
  result: { asked: Degree; chosen: Degree } | null;
  /** The degree whose path is sounding, outlined. */
  sounding: Degree | null;
  onPick: (degree: Degree) => void;
}) {
  return (
    <div
      className="answers tiles"
      role="group"
      aria-label="Answers"
      data-columns={answerColumns(degrees.length)}
    >
      {degrees.map((degree) => {
        const mark = !result
          ? null
          : degree === result.asked
            ? "✓"
            : degree === result.chosen
              ? "✗"
              : null;
        const className = [
          "answer",
          mark === "✓" ? "right" : mark === "✗" ? "picked" : null,
          result && sounding === degree ? "sounding" : null,
        ]
          .filter(Boolean)
          .join(" ");
        return (
          <button
            key={degree}
            type="button"
            className={className}
            onClick={() => onPick(degree)}
            disabled={disabled}
            aria-pressed={result?.chosen === degree}
            aria-keyshortcuts={degreeKey(degree)}
          >
            {result && <PlayIcon />}
            <span className="answer-label" data-key={degreeKey(degree)}>
              <span className="degree-number">
                {DEGREE_INFO[degree].number}
              </span>{" "}
              <span className="degree-syllable">
                {DEGREE_INFO[degree].syllable}
              </span>
            </span>
            {mark && (
              <span className="mark" aria-hidden="true">
                {" "}
                {mark}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
