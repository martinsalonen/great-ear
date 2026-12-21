import { MELODY_STEPS, hitsTarget, melodyStep, type Tune } from "./melodies";
import { NEWEST_ANSWERS, RIGHT_POINTS, WRONG_POINTS } from "./progress";

export const MELODY_POINTS = 30;
export const RECALL_STREAK = 2;
export type Drill = "practice" | "recall";

export interface MelodyProgress {
  step: number;
  drill: Drill;
  points: number;
  target: number;
  streak: number;
  /** Completed questions in this drill, including misses. */
  completed: number;
}

export function startDrill(
  step = 1,
  drill: Drill = "practice",
): MelodyProgress {
  return { step, drill, points: 0, target: 0, streak: 0, completed: 0 };
}

export function melodyLength({
  step,
  drill,
  completed,
}: MelodyProgress): number {
  if (step === 9 && drill === "practice" && completed < 3) return 7;
  return melodyStep(step).length;
}

/** One drill forward or back, keeping the learner at either end. */
export function adjacentDrill(
  { step, drill }: MelodyProgress,
  by: 1 | -1,
): MelodyProgress | null {
  if (by === 1) {
    if (drill === "practice") return startDrill(step, "recall");
    return step < MELODY_STEPS.length ? startDrill(step + 1) : null;
  }
  if (drill === "recall") return startDrill(step);
  return step > 1 ? startDrill(step - 1, "recall") : null;
}

/** Each requirement has to be met on the same answer. */
export function readyToAdvance(p: MelodyProgress): boolean {
  return (
    p.points === MELODY_POINTS &&
    (melodyStep(p.step).target === null || p.target === NEWEST_ANSWERS) &&
    (p.drill === "practice" || p.streak === RECALL_STREAK)
  );
}

export function towardsMoveOn(p: MelodyProgress): number {
  const targetLeft =
    melodyStep(p.step).target === null ? 0 : NEWEST_ANSWERS - p.target;
  const streakLeft = p.drill === "practice" ? 0 : RECALL_STREAK - p.streak;
  const left = Math.max(MELODY_POINTS - p.points, targetLeft, streakLeft);
  return 1 - left / MELODY_POINTS;
}

/** Both arrays include the given do. Mark it separately so it can't earn
 * points, count in the stats or clear a previous mistake. */
export function scoreMelody(
  progress: MelodyProgress,
  asked: Tune,
  chosen: Tune,
) {
  const step = melodyStep(progress.step);
  const given = step.starts.length === 1;
  if (
    asked.length !== melodyLength(progress) ||
    chosen.length !== asked.length ||
    (given && chosen[0] !== asked[0])
  ) {
    throw new RangeError("expected a complete melody");
  }
  let { points, target } = progress;
  const correct = asked.map((degree, i) => {
    if (given && i === 0) return null;
    const right = degree === chosen[i];
    points = Math.min(
      MELODY_POINTS,
      Math.max(0, points + (right ? RIGHT_POINTS : -WRONG_POINTS)),
    );
    if (right && hitsTarget(step.target, asked[i - 1], degree)) {
      target = Math.min(NEWEST_ANSWERS, target + 1);
    } else if (!right && step.target === chosen[i]) {
      // Only a degree can be overused. Leaps earn credit at the landing.
      target = Math.max(0, target - 1);
    }
    return right;
  });
  const perfect = !correct.includes(false);
  const result = { correct, perfect };
  // Only the final Recall remains in place after passing. Let the learner
  // continue practising without taking away their completed course.
  if (readyToAdvance(progress) && !adjacentDrill(progress, 1)) {
    return { result, progress };
  }
  const scored: MelodyProgress = {
    ...progress,
    points,
    target,
    completed: progress.completed + 1,
    streak:
      progress.drill === "recall" && perfect
        ? Math.min(RECALL_STREAK, progress.streak + 1)
        : 0,
  };
  const next = readyToAdvance(scored) ? adjacentDrill(scored, 1) : null;
  return { result, progress: next ?? scored };
}
