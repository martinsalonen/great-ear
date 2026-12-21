import { MELODY_STEPS, melodyLabel, melodyStep } from "../core/melodies";
import {
  MELODY_POINTS,
  RECALL_STREAK,
  adjacentDrill,
  melodyCourseComplete,
  towardsMoveOn,
  type MelodyProgress,
} from "../core/melodyProgress";
import { RECALL_HEARINGS } from "../core/melodyQuiz";
import { NEWEST_ANSWERS, RIGHT_POINTS, WRONG_POINTS } from "../core/progress";
import { Course, CourseBar, CourseNext } from "./course";

function focusOf(step: number) {
  const { target } = melodyStep(step);
  if (typeof target === "number") return melodyLabel(target);
  if (target) return target.join("↔");
  return step === 1 ? "steps and repeats" : "longer phrases";
}

function stepText(progress: MelodyProgress) {
  if (melodyCourseComplete(progress)) return "Major complete";
  const { step, drill, points, target, streak } = progress;
  const parts = [
    `Step ${step} of ${MELODY_STEPS.length}`,
    drill === "practice" ? "Practice" : "Recall",
    `${points}/${MELODY_POINTS} points`,
  ];
  if (melodyStep(step).target !== null) {
    parts.push(`${focusOf(step)} · ${target}/${NEWEST_ANSWERS}`);
  }
  if (drill === "recall") parts.push(`${streak}/${RECALL_STREAK} in a row`);
  return parts.join(" · ");
}

export function MelodyCourse({
  progress,
  busy,
  onStep,
}: {
  progress: MelodyProgress;
  busy: boolean;
  onStep: (by: 1 | -1) => void;
}) {
  const { step, drill } = progress;
  return (
    <>
      <details className="settings">
        <summary>How to play</summary>
        <p>
          Listen for the key, then tap the notes of the melody in order. At the
          start of a step you'll hear two labelled examples first. Both 1 and 8
          are do, an octave apart.
        </p>
        <p>
          Use the numbers on your keyboard or tap the tiles. Tap ⌫ or press
          Backspace to undo. A plays the melody, C plays your answer after a
          mistake and Space starts the next question.
        </p>
        <p>
          In Practice, replay as often as you like. The key changes after five
          tunes. In Recall, each tune has a new key and you can hear it{" "}
          {RECALL_HEARINGS} times.
        </p>
        <p>
          Earn {RIGHT_POINTS} point for each right note and lose {WRONG_POINTS}{" "}
          for each wrong one. Reach {MELODY_POINTS} points in each drill. For a
          new note or leap, get it right {NEWEST_ANSWERS} times. Choosing the
          new note where it doesn't belong takes one off that count. In Recall,
          also get {RECALL_STREAK} whole tunes right in a row.
        </p>
        <p>
          Use ‹ and › to revisit or skip drills. Entering a drill starts its
          counts at zero.
        </p>
      </details>
      <Course progressive>
        <p className="level-line">Major · {focusOf(step)}</p>
        <div className="step-line">
          <button
            type="button"
            className="step-button"
            aria-label="Step down"
            disabled={busy || !adjacentDrill(progress, -1)}
            onClick={() => onStep(-1)}
          >
            ‹
          </button>
          <p role="status">{stepText(progress)}</p>
          <button
            type="button"
            className="step-button"
            aria-label="Step up"
            disabled={busy || !adjacentDrill(progress, 1)}
            onClick={() => onStep(1)}
          >
            ›
          </button>
          <CourseBar
            steps={MELODY_STEPS.length}
            step={step}
            drills={2}
            drill={drill === "practice" ? 0 : 1}
            fill={towardsMoveOn(progress)}
            complete={melodyCourseComplete(progress)}
          />
        </div>
        <CourseNext
          round={drill === "practice" ? "Recall" : null}
          step={
            step < MELODY_STEPS.length
              ? { number: step + 1, adds: focusOf(step + 1) }
              : null
          }
          level={null}
        />
      </Course>
    </>
  );
}
