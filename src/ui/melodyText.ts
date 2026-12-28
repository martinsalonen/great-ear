import {
  MELODY_STEPS,
  melodyLabel,
  melodyStep,
  type MelodyDegree,
} from "../core/melodies";
import {
  MELODY_POINTS,
  RECALL_STREAK,
  melodyCourseComplete,
  type MelodyProgress,
} from "../core/melodyProgress";
import { NEWEST_ANSWERS } from "../core/progress";
import { degreeText } from "./degreeText";
import type { LabelMode } from "./intervalLabels";
export function focusOf(step: number) {
  const { target } = melodyStep(step);
  if (typeof target === "number") return melodyLabel(target);
  if (target) return target.join("↔");
  return step === 1 ? "steps and repeats" : "longer phrases";
}

export function stepText(progress: MelodyProgress) {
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

export function melodyText(degree: MelodyDegree, mode: LabelMode) {
  if (degree !== 8) return degreeText(degree, mode);
  return {
    name: mode === "numbers" ? "" : mode === "solfege" ? "Do′" : "Do",
    number: mode === "solfege" ? "" : "8",
  };
}
