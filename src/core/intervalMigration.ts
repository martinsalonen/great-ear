import { SCALES, type Scale } from "./intervals";
import {
  finalStep,
  goToStep,
  lastStep,
  masteredGroups,
  startOf,
  startStep,
  withProgress,
  type Progress,
  type StepProgress,
} from "./progress";

/** Keep version 1's direction records alongside the new progress. They
 * determine the initial place and give credit on later steps too. */
export function migrateIntervals(saved: Progress): Progress {
  const known = masteredGroups(saved, "both");
  let result = saved;
  for (const scale of SCALES) {
    const group = saved[scale];
    if (!group?.ascending && !group?.descending && !group?.both) continue;
    const at = resume(scale, startOf(scale, known), group);
    result = withProgress(result, scale, "melodic", at);
  }
  return result;
}

function resume(
  scale: Scale,
  entry: ReturnType<typeof startOf>,
  group: NonNullable<Progress[Scale]>,
): StepProgress {
  const { ascending: up, descending: down, both: mixed } = group;
  if (mixed && mixed.step >= finalStep(scale)) return mixed;

  // The earlier direction is the first step still needing practice.
  // Finishing both leaves the mixed rounds of the last step.
  const step = Math.min(
    lastStep(scale),
    Math.max(entry.step, Math.min(up?.step ?? 1, down?.step ?? 1)),
  );
  const focus =
    step === entry.step && entry.focus !== undefined
      ? { focus: entry.focus }
      : {};

  // Mixed practice could be ahead of either direction. Only the opening
  // drops its single-register low and high drills.
  if (mixed && mixed.step >= step) {
    const old = mixed.drill ?? 0;
    if (mixed.step !== 1) return { ...mixed, drill: old + 2 };
    if (old === 1 || old === 2)
      return { ...goToStep(scale, 1, "melodic", 3), ...focus };
    return { ...mixed, drill: old === 0 ? 2 : 3 };
  }

  const first = startStep(scale, step, "melodic", group);
  const old = first.drill === 0 ? up : first.drill === 1 ? down : undefined;
  // A score only transfers to the same step, direction and register.
  if (old?.step === step && !old.drill) {
    return { ...first, ...old, drill: first.drill };
  }
  return { ...first, ...focus };
}
