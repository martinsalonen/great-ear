import type { MemoryQuiz } from "../core/memoryQuiz";
import { canAnswerMemory } from "../core/memoryQuiz";
import { melodyLabel } from "../core/melodies";
import type { MemoryCue, MemoryRow } from "../core/memorySchedule";
import { ExerciseIcon } from "./ExerciseIcons";
import { PlayIcon } from "./PlayIcon";
import { melodyText } from "./melodyText";
import type { LabelMode } from "./intervalLabels";

export function MemoryDial({
  quiz,
  mode,
  cue,
  pick,
  hear,
  compare,
}: {
  quiz: MemoryQuiz;
  mode: LabelMode;
  cue: MemoryCue | null;
  pick: (i: number) => void;
  hear: (i: number, row: MemoryRow) => void;
  compare: () => void;
}) {
  const { question, chosen } = quiz;
  const { first, changed } = question;
  const answered = chosen !== null;
  return (
    <div className="memory-dial">
      <svg viewBox="0 0 240 240" aria-hidden="true" className="memory-rim">
        <circle cx="120" cy="120" r="119" strokeWidth="1.6" />
        {Array.from({ length: 60 }, (_, i) => (
          <path
            key={i}
            d={i % 5 ? "M120 11v5" : "M120 11v9"}
            strokeWidth="1.3"
            transform={`rotate(${6 * i} 120 120)`}
          />
        ))}
      </svg>
      <div
        role="group"
        aria-label={answered ? "Play notes" : "Answers"}
        className="memory-positions"
      >
        {first.map((_, i) => {
          const angle = (i * 2 * Math.PI) / first.length;
          const where = {
            left: 50 + 50 * Math.sin(angle) + "%",
            top: 50 - 50 * Math.cos(angle) + "%",
          };
          const active = cue?.slot === i;
          const name = "Note " + (i + 1);
          if (!answered)
            return (
              <button
                key={i}
                className={"memory-slot" + (active ? " sounding" : "")}
                style={where}
                aria-label={name}
                aria-keyshortcuts={String(i + 1)}
                disabled={!canAnswerMemory(quiz)}
                onClick={() => pick(i)}
              >
                {i + 1}
              </button>
            );
          const picked = chosen === i,
            split = i === changed;
          const result = picked ? (split ? "right" : "wrong") : undefined;
          function pitch(row: MemoryRow) {
            const degree = question[row][i]!;
            const { name: syllable, number } = melodyText(degree, mode);
            const title =
              name +
              (picked ? ", your choice" : "") +
              (split ? ", correct" : picked ? ", incorrect" : "");
            const tune = split
              ? row === "first"
                ? "first tune"
                : "second tune"
              : "both tunes";
            return (
              <button
                type="button"
                className={
                  row +
                  (active && (!split || cue.row === row) ? " sounding" : "")
                }
                aria-label={`${title}. Play ${melodyLabel(degree)}, ${tune}`}
                onClick={() => hear(i, row)}
              >
                {syllable && <span>{syllable}</span>}
                {number && <span>{number}</span>}
              </button>
            );
          }
          return (
            <div
              key={i}
              style={where}
              className={"memory-slot" + (split ? " split" : "")}
              data-result={result}
            >
              <span className="memory-number">{name}</span>
              {pitch("first")}
              {split && (
                <>
                  <span className="memory-shift" aria-hidden="true">
                    →
                  </span>
                  {pitch("second")}
                </>
              )}
              {picked && <b aria-hidden="true">{split ? "✓" : "×"}</b>}
            </div>
          );
        })}
      </div>
      {answered ? (
        <button
          type="button"
          className="memory-hub"
          aria-keyshortcuts="C"
          onClick={compare}
        >
          <ExerciseIcon exercise="memory" />
          <span>
            <PlayIcon /> Compare
          </span>
        </button>
      ) : (
        <div className="memory-hub">
          <ExerciseIcon exercise="memory" />
        </div>
      )}
    </div>
  );
}
