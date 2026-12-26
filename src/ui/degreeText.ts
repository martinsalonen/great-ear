import { DEGREE_INFO, type Degree } from "../core/degrees";
import type { LabelMode } from "./intervalLabels";
export function degreeText(degree: Degree, mode: LabelMode) {
  const { number, syllable } = DEGREE_INFO[degree];
  const name = syllable.charAt(0).toUpperCase() + syllable.slice(1);
  return {
    name: mode === "numbers" ? "" : name,
    number: mode === "solfege" ? "" : number,
  };
}
export function describeDegree(degree: Degree, mode: LabelMode) {
  const { name, number } = degreeText(degree, mode);
  return [name, number].filter(Boolean).join(" · ");
}
