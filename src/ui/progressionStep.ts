import { NEWEST_ANSWERS } from "../core/progress";
import {
  TO_MOVE_ON,
  finalProgressionStep,
  lastProgressionStep,
  newestStillNeeded,
  type ProgressionStepProgress,
} from "../core/progressionProgress";
import { numeralLabel, type ProgressionLevel } from "../core/progressions";

export const LEVEL_LABELS: Record<ProgressionLevel, string> = {
  major: "Major",
  minor: "Minor",
  borrowed: "Borrowed chords in major",
};

/** Each drill as the step line names it, and as it's announced. */
const DRILL_NAMES = ["3 chords", "new key", "4 chords", "5 chords"];
/** "Step 2 of 5 · new key · 4/24 points · ii: 1 of 5". */
export function stepText(
  level: ProgressionLevel,
  progress: ProgressionStepProgress,
): string {
  const { step, points } = progress;
  if (step >= finalProgressionStep(level)) {
    return `${LEVEL_LABELS[level]} complete`;
  }
  const where = `Step ${step} of ${lastProgressionStep(level)} · ${DRILL_NAMES[progress.drill] ?? ""}`;
  const started =
    points > 0 || Object.values(progress.newest).some((n) => (n ?? 0) > 0);
  if (!started) return `${where} · 0/${TO_MOVE_ON} points`;
  const counts = newestStillNeeded(level, progress).filter(
    ({ needed }) => needed > 0,
  );
  const counted = `${where} · ${points}/${TO_MOVE_ON} points`;
  return counts.length
    ? `${counted} · ${counts
        .map(
          ({ numeral }) =>
            `${numeralLabel(numeral)}: ${progress.newest[numeral] ?? 0} of ${NEWEST_ANSWERS}`,
        )
        .join(" · ")}`
    : counted;
}
