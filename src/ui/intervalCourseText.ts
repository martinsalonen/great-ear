import {
  SCALE_INFO,
  intervalLabel,
  type DirectionMode,
  type Scale,
  type Sound,
} from "../core/intervals";
import {
  NEWEST_ANSWERS,
  TO_MOVE_UP,
  rotationAt,
  finalStep,
  lastStep,
  newestToMoveUp,
  stepNewest,
  type Level,
  type StepProgress,
  type Drill,
} from "../core/progress";
const MODE_SUMMARY: Record<DirectionMode, string> = {
  ascending: "ascending",
  descending: "descending",
  both: "both directions",
};

/** Direction changes are shown on the level line. The step line has
 * room for the register when the drill moves out of the middle octave. */
function registerName(drill: Drill) {
  switch (drill.register) {
    case 2:
      return "low octave";
    case 4:
      return "high octave";
    case null:
      return "every octave";
    case 3:
      return "";
  }
}

export function roundName(drill: Drill) {
  return registerName(drill) || (drill.mode && MODE_SUMMARY[drill.mode]);
}

export function drillNews(drill: Drill) {
  if (drill.register === null) return "roots and octaves change every question";
  if (drill.register === 3) return roundName(drill);
  return `${registerName(drill)}, roots change every question`;
}

export function levelName({ scale }: Level): string {
  return SCALE_INFO[scale].label;
}

/** A level's name and that it's complete: "Major complete". */
export function completeText(level: Level): string {
  return `${levelName(level)} complete`;
}

export function stepText(
  scale: Scale,
  track: Sound,
  progress: StepProgress,
): string {
  const last = lastStep(scale);
  const { step, points } = progress;
  if (step >= finalStep(scale)) return completeText({ scale, track });
  const drill = registerName(rotationAt(scale, progress, track));
  const where = drill
    ? `Step ${step} of ${last} · ${drill}`
    : step >= last
      ? `Step ${step} of ${last}, all of them`
      : `Step ${step} of ${last}`;
  if (points === 0 && progress.newest === 0) {
    return `${where} · 0/${TO_MOVE_UP} points`;
  }
  const counted = `${where} · ${points}/${TO_MOVE_UP} points`;
  const name = stepNewest(progress, scale);
  return name !== null && newestToMoveUp(progress, scale) > 0
    ? `${counted} · ${intervalLabel(name)}s: ${progress.newest} of ${NEWEST_ANSWERS}`
    : counted;
}
