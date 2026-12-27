import {
  finalChordStep,
  lastChordStep,
  newestStillNeeded,
  type ChordLevel,
  type ChordStepProgress,
} from "../core/chordProgress";
import { GROUP_LABELS, QUALITY_INFO } from "../core/chords";
import { NEWEST_ANSWERS, TO_MOVE_UP } from "../core/progress";
/** Each step's drills after the first, as the step line names them. */
const DRILL_NAMES = ["", "together", "inversions", "every octave"];
/**
 * Where the course is: "Step 2 of 3", with the drill after the first;
 * then the points and the new qualities' right answers, as on the other
 * pages.
 */
export function stepText(
  level: ChordLevel,
  progress: ChordStepProgress,
): string {
  const last = lastChordStep(level);
  const { step, points } = progress;
  if (step >= finalChordStep(level)) return `${GROUP_LABELS[level]} complete`;
  const drill = DRILL_NAMES[progress.drill];
  const where = drill
    ? `Step ${step} of ${last} · ${drill}`
    : `Step ${step} of ${last}`;
  const counts = newestStillNeeded(progress, level).filter(
    ({ needed }) => needed > 0,
  );
  const started =
    points > 0 || Object.values(progress.newest).some((n) => (n ?? 0) > 0);
  if (!started) return `${where} · 0/${TO_MOVE_UP} points`;
  const counted = `${where} · ${points}/${TO_MOVE_UP} points`;
  return counts.length
    ? `${counted} · ${counts
        .map(
          ({ quality }) =>
            `${QUALITY_INFO[quality].label}: ${progress.newest[quality] ?? 0} of ${NEWEST_ANSWERS}`,
        )
        .join(" · ")}`
    : counted;
}
