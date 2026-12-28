import { melodyLabel, melodyStep, type MelodyDegree } from "../core/melodies";
import type { MelodyQuizState } from "../core/melodyQuiz";
import { melodyText } from "./melodyText";
import type { LabelMode } from "./intervalLabels";
import { PlayIcon } from "./PlayIcon";

export function MelodySlots({
  quiz,
  mode,
  melody = false,
  sounding,
  selected,
  onPlay,
  onHear,
}: {
  quiz: MelodyQuizState;
  mode: LabelMode;
  melody?: boolean;
  sounding: number | null;
  selected: number;
  onPlay: () => void;
  onHear: (degree: MelodyDegree, index: number) => void;
}) {
  const { question, entered, lastResult } = quiz;
  const title = melody ? "Melody" : "Your answer";
  const count = question.notes.length;
  return (
    <div className="tune-row">
      {lastResult ? (
        <button
          type="button"
          className="tune-label"
          aria-label={melody ? "Play the melody" : "Play your answer"}
          aria-keyshortcuts={melody || lastResult.perfect ? "A" : "C"}
          onClick={onPlay}
        >
          <PlayIcon />
          {title}
        </button>
      ) : (
        <span className="tune-label">{title}</span>
      )}
      <ol
        className="tune-notes"
        role="list"
        aria-label={title}
        style={{
          gridTemplateColumns: "repeat(" + count + ", minmax(0, 92px))",
        }}
      >
        {question.notes.map((asked, index) => {
          const degree = melody ? asked : entered[index];
          const given = melodyStep(question.step).given && index === 0;
          const correct = lastResult?.correct[index];
          const wrong = correct === false;
          const mark = melody || correct == null ? null : correct ? "✓" : "×";
          const position = "Note " + (index + 1);
          const name = degree ? melodyLabel(degree) : "not entered yet";
          const label = position + ", " + name + (given ? ", given" : "");
          const text = degree && melodyText(degree, mode);
          const description = melody
            ? label + " in the melody"
            : wrong
              ? position +
                ", you chose " +
                name +
                ". It was " +
                melodyLabel(asked)
              : given
                ? label
                : label + ", right";
          const content = (
            <>
              {mark && (
                <span className="tune-mark" aria-hidden="true">
                  {mark}
                </span>
              )}
              {text?.name && <span>{text.name}</span>}
              {text?.number && (
                <span className="tune-number">{text.number}</span>
              )}
            </>
          );
          return (
            <li
              key={index}
              data-degree={degree}
              data-result={wrong ? (melody ? "fix" : "wrong") : undefined}
              data-selected={wrong && index === selected}
              data-current={!lastResult && index === entered.length}
              className={index === sounding ? "sounding" : undefined}
            >
              {lastResult && degree ? (
                <button
                  type="button"
                  aria-label={description + ". Play " + name}
                  onClick={() => onHear(degree, index)}
                >
                  {content}
                </button>
              ) : (
                <span role="group" aria-label={label}>
                  {content}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
