import { Midi, Note, Scale } from "tonal";
import { NOTE_DURATION, type NoteEvent } from "./schedule";

/**
 * Keys a learner plays on the on-screen piano after an answer (#31).
 */

/**
 * One key's note, as the piano plays it: struck like a single note of a
 * question, and as long as one in the exercise it's played in, so it
 * sounds the same as the notes heard. Intervals' by default; Scale degrees
 * passes its own.
 */
export function keyEvent(
  note: string,
  duration: number = NOTE_DURATION,
): NoteEvent {
  const midi = Note.midi(note);
  if (midi === null) throw new RangeError(`not a note: ${note}`);
  return { note, midi, time: 0, duration };
}

/** The notes of a root's major scale: how Intervals spells a key (#31). */
export function majorScaleOf(root: string): string[] {
  return Scale.get(`${Note.pitchClass(root)} major`).notes;
}

/**
 * A key's note with its octave, spelled for the key being practised: as
 * the scale spells it, E♯ included, or else on the scale's side, with
 * sharps in a key with sharps and flats otherwise, as Tonal and the app's
 * keys do. "F#4" for MIDI 66 in D major, "Gb4" in C major. Never a double
 * sharp or flat, which is hard to read on a key: chromatic A♭, spelled
 * from G♯, has F𝄪 for G, which takes the key's side instead.
 */
export function spellKey(midi: number, scale: readonly string[]): string {
  const chroma = Midi.chroma(midi);
  const inScale = scale.find(
    (note) => Note.chroma(note) === chroma && Note.accidentals(note).length < 2,
  );
  // In the octave of its pitch: B♯ and C♭ sit across the octave line.
  if (inScale !== undefined) {
    return Note.enharmonic(Midi.midiToNoteName(midi), inScale);
  }
  const sharps = scale.some((note) => Note.accidentals(note).includes("#"));
  return Midi.midiToNoteName(midi, { sharps });
}
