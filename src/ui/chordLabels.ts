import { Interval } from "tonal";
import { INTRODUCED_AFTER } from "../core/chordProgress";
import { type ChordQuizState } from "../core/chordQuiz";
import {
  QUALITY_INFO,
  qualityIntervals,
  midiOf,
  playedInversion,
  questionNotes,
  type ChordQuality,
} from "../core/chords";

import { ALL_DEGREES, DEGREE_INFO } from "../core/degrees";
import { degreeText } from "./degreeText";
import { type LabelMode } from "./intervalLabels";

export const qualityName = (q: ChordQuality) => QUALITY_INFO[q].label;

const degreesByInterval = new Map(
  ALL_DEGREES.map((d) => [DEGREE_INFO[d].interval, d]),
);
export function tag(interval: string, mode: LabelMode) {
  const d = degreesByInterval.get(interval);
  if (d !== undefined) return { ...degreeText(d, mode), degree: String(d) };

  // Two chord spellings share a piano key with a different scale degree.
  // Keep the written alteration even when only the syllable is visible.
  const [degree, syllable, digit] =
    interval === "5A"
      ? ["#5", "Si", "♯5"]
      : interval === "7d"
        ? ["bb7", "La", "𝄫7"]
        : [undefined, "", interval];
  return {
    degree,
    name: mode === "numbers" ? "" : syllable,
    number: mode === "solfege" ? "" : digit,
  };
}
export function word(i: string, m: LabelMode) {
  const { name, number } = tag(i, m);
  return [name, number].filter(Boolean).join(" ");
}
export function tones(q: ChordQuizState["question"], kind: ChordQuality) {
  const intervals = qualityIntervals(kind);
  const inv = playedInversion(kind, q.inversion);
  return questionNotes(q, kind).map((note, i) => ({
    note,
    midi: midiOf(note),
    interval: intervals[(i + inv) % intervals.length]!,
  }));
}
export function neighbour(kind: ChordQuality, pool: readonly ChordQuality[]) {
  const before = INTRODUCED_AFTER[kind];
  if (before && pool.includes(before)) return before;
  const ints = qualityIntervals(kind);
  const dist = (q: ChordQuality) =>
    qualityIntervals(q).reduce(
      (sum, i, k) =>
        sum +
        Math.abs(
          (Interval.semitones(i) ?? 0) - (Interval.semitones(ints[k]!) ?? 0),
        ),
      0,
    );
  return [...pool]
    .filter((q) => q !== kind)
    .sort((a, b) => dist(a) - dist(b))[0]!;
}
export function explain(q: ChordQuality, other: ChordQuality, mode: LabelMode) {
  const a = qualityIntervals(q),
    b = qualityIntervals(other);
  const changes = a
    .map((i, n) => ({ i, prev: b[n]! }))
    .filter((c) => c.i !== c.prev);
  if (changes.length === 1) {
    const { i, prev } = changes[0]!;
    const by = (Interval.semitones(i) ?? 0) - (Interval.semitones(prev) ?? 0);
    return (
      word(i, mode) +
      " is " +
      (Math.abs(by) === 1
        ? "a half step"
        : Math.abs(by) === 2
          ? "a whole step"
          : Math.abs(by) + " semitones") +
      " " +
      (by > 0 ? "above " : "below ") +
      word(prev, mode) +
      "."
    );
  }
  return (
    changes.length +
    " notes differ from " +
    qualityName(other).toLowerCase() +
    "."
  );
}
