import {
  midiOf,
  placeNote,
  questionPlace,
  semitones,
  type Degree,
  type DegreeQuestion,
} from "./degrees";

// Never use the hidden note's octave to place the keyboard before grading.
// After grading the same physical keys cover the octave of the resolution.
export function pianoTonic(
  question: DegreeQuestion,
  graded: boolean,
  introduction?: Degree,
) {
  const { tonic, register, place } = question;
  const octave = graded
    ? place.octave
    : questionPlace(tonic, introduction ?? 1, register).octave;
  return midiOf(placeNote(tonic, { degree: 1, octave }));
}

export function degreeAt(offset: number, degrees: readonly Degree[]) {
  // A black-key tonic has a spare white key at either end.
  if (offset < 0 || offset > 12) return undefined;
  return degrees.find((degree) => semitones(degree) === offset % 12);
}
