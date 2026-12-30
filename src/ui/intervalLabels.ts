import type { Degree } from "../core/degrees";
import { Interval } from "tonal";
import { degreeText } from "./degreeText";

export type LabelMode = "both" | "numbers" | "solfege";

// These are distances from the lower note, even in a descending question.
// The same syllable one octave up has a different interval number.
const NOTES: Degree[] = [1, "b2", 2, "b3", 3, 4, "#4", 5, "b6", 6, "b7", 7];

export function intervalNote(
  distance: number,
  mode: LabelMode,
  root: string,
  pitch: string,
) {
  const offset = distance % 12;
  // Spell the tritone as printed on the keyboard. C–F♯ and C–G♭
  // sound alike but have different syllables.
  const flatFive = offset === 6 && Interval.distance(root, pitch) === "5d";
  const degree = flatFive ? "b5" : NOTES[offset]!;
  const { name, number } = degreeText(degree, mode);
  return {
    degree: String(degree),
    name,
    number:
      distance < 12
        ? number
        : number.replace(/\d/, (n) => String(Number(n) + 7)),
  };
}

export function readLabelMode(value: unknown): LabelMode {
  return value === "numbers" || value === "solfege" ? value : "both";
}
