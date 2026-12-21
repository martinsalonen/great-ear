/**
 * The scale-degree exercise's answers as tiles, up to four in a row: each
 * degree's number over its syllable. After an answer every tile shows a
 * play icon, as tapping one plays that degree's path to do.
 */

import { DEGREE_INFO, type Degree } from "../core/degrees";
import { answerColumns } from "./answerLayout";
import { AnswerTile } from "./Exercise";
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
      {degrees.map((degree) => (
        <AnswerTile
          key={degree}
          value={degree}
          shortcut={degreeKey(degree)}
          disabled={disabled}
          result={result}
          sounding={sounding === degree}
          onPick={onPick}
        >
          <span className="degree-number">{DEGREE_INFO[degree].number}</span>{" "}
          <span className="degree-syllable">
            {DEGREE_INFO[degree].syllable}
          </span>
        </AnswerTile>
      ))}
    </div>
  );
}
