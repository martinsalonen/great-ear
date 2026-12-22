import { SCALES, type Scale } from "./intervals";
import {
  finalStep,
  goToStep,
  lastStep,
  masteredGroups,
  startOf,
  withProgress,
  type Progress,
  type StepProgress,
} from "./progress";

/** Version 1 had a separate ladder in each direction. Keep those snapshots
 * alongside the new progress, but only use them to choose a place once. */
export function migrateIntervals(saved: Progress): Progress {
  const known = masteredGroups(saved, "both");
  let result = saved;
  for (const scale of SCALES) {
    const { ascending, descending, both } = saved[scale] ?? {};
    if (!ascending && !descending && !both) continue;
    const at = resume(
      scale,
      startOf(scale, known),
      ascending,
      descending,
      both,
    );
    result = withProgress(result, scale, "melodic", at);
  }
  return result;
}

function resume(
  scale: Scale,
  entry: ReturnType<typeof startOf>,
  up?: StepProgress,
  down?: StepProgress,
  mixed?: StepProgress,
): StepProgress {
  if (mixed && mixed.step >= finalStep(scale)) return mixed;

  // The earlier direction is the first step still needing practice.
  // Finishing both leaves the mixed rounds of the last step.
  const step = Math.min(
    lastStep(scale),
    Math.max(entry.step, Math.min(up?.step ?? 1, down?.step ?? 1)),
  );
  const fresh = (drill: number): StepProgress => ({
    ...goToStep(scale, step, "melodic", drill),
    ...(step === entry.step &&
      entry.focus !== undefined && { focus: entry.focus }),
  });

  // Mixed practice could be ahead of either direction. Only the opening
  // drops its single-register low and high drills.
  if (mixed && mixed.step >= step) {
    const old = mixed.drill ?? 0;
    if (mixed.step !== 1) return { ...mixed, drill: old + 2 };
    if (old === 1 || old === 2) return fresh(3);
    return { ...mixed, drill: old === 0 ? 2 : 3 };
  }

  const passedMiddle = (at?: StepProgress) =>
    at && (at.step > step || (at.step === step && (at.drill ?? 0) > 0));
  const upDone = passedMiddle(up);
  const downDone = passedMiddle(down);
  if (upDone && downDone) return fresh(2);
  const drill = upDone ? 1 : 0;
  const old = upDone ? down : up;
  // A score only transfers to the same step, direction and register.
  const match = old?.step === step && !old.drill;
  return {
    ...(match ? { ...old, drill } : fresh(drill)),
    ...(downDone && { skipDescending: true }),
  };
}
