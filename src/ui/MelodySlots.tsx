import { melodyLabel, melodyStep, type MelodyDegree } from "../core/melodies";
import type { MelodyQuizState } from "../core/melodyQuiz";
import { PlayIcon } from "./PlayIcon";

export function MelodySlots({
  quiz,
  melody = false,
  sounding,
  onUndo,
  onHear,
}: {
  quiz: MelodyQuizState;
  /** After a miss, the second row plays the actual melody. */
  melody?: boolean;
  sounding: number | null;
  onUndo?: () => void;
  onHear: (degree: MelodyDegree, index: number) => void;
}) {
  const { question, entered, lastResult } = quiz;
  const rules = melodyStep(question.step);
  const title = melody ? "Melody" : "Your answer";
  return (
    <>
      {lastResult && !lastResult.perfect && (
        <p className="slots-label" aria-hidden="true">
          {title}
        </p>
      )}
      <ol
        className="melody-slots"
        role="list"
        aria-label={title}
        style={{ "--slots": rules.length } as React.CSSProperties}
      >
        {question.notes.map((asked, index) => {
          const degree = melody ? asked : entered[index];
          const given = rules.given && index === 0;
          const undo = !given && !lastResult && index === entered.length - 1;
          const correct = lastResult?.correct[index];
          const mark = melody || correct == null ? null : correct ? "✓" : "✗";
          const classes = [
            "slot",
            given && "given",
            !lastResult && index === entered.length && "current",
            sounding === index && "sounding",
            mark === "✗" && "picked",
            (mark === "✓" || (melody && correct === false)) && "right",
          ]
            .filter(Boolean)
            .join(" ");
          const position = `Note ${index + 1}`;
          const name = degree ? melodyLabel(degree) : "not entered yet";
          const label = `${position}, ${name}${given ? ", given" : ""}`;
          const content = (
            <>
              {degree}
              {given && <span className="given-label">Given</span>}
              {mark && (
                <span className="mark" aria-hidden="true">
                  {mark}
                </span>
              )}
            </>
          );
          if (lastResult && degree) {
            const description = melody
              ? `${label} in the melody`
              : correct === false
                ? `${position}, you chose ${name}. It was ${melodyLabel(asked)}`
                : given
                  ? label
                  : `${label}, right`;
            return (
              <li key={index}>
                <button
                  className={classes}
                  type="button"
                  aria-label={`${description}. Play ${name}`}
                  onClick={() => onHear(degree, index)}
                >
                  <PlayIcon />
                  {content}
                </button>
              </li>
            );
          }
          return (
            <li key={index}>
              {undo ? (
                <button
                  className={classes}
                  type="button"
                  aria-label={`Remove note ${index + 1}, ${name}`}
                  aria-keyshortcuts="Backspace"
                  onClick={onUndo}
                >
                  {content}
                  <span className="mark" aria-hidden="true">
                    ⌫
                  </span>
                </button>
              ) : (
                <span className={classes} role="group" aria-label={label}>
                  {content}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </>
  );
}
