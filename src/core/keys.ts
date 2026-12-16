import { Midi, Note, Scale } from "tonal";
import { NOTE_DURATION, type NoteEvent } from "./schedule";

/**
 * Keys a learner plays on the on-screen piano after an answer (#31).
 */

/**
 * One key's note, as the piano plays it: struck like a single note of a
 * question, and as long, so it sounds the same as the notes heard.
 */
export function keyEvent(note: string): NoteEvent {
  const midi = Note.midi(note);
  if (midi === null) throw new RangeError(`not a note: ${note}`);
  return { note, midi, time: 0, duration: NOTE_DURATION };
}

/** The notes of a root's major scale: how Intervals spells a key (#31). */
export function majorScaleOf(root: string): string[] {
  return Scale.get(`${Note.pitchClass(root)} major`).notes;
}

/**
 * A key's note with its octave, spelled for the key being practised: as
 * the scale spells it, E♯ included, or else on the scale's side, with
 * sharps in a key with sharps and flats otherwise, as Tonal and the app's
 * keys do. "F#4" for MIDI 66 in D major, "Gb4" in C major. Where the scale
 * spells a pitch twice, as Chromatic's ♯4 and ♭5 do, the plainer name; and
 * never a double sharp or flat, which is hard to read on a key.
 */
export function spellKey(midi: number, scale: readonly string[]): string {
  const chroma = Midi.chroma(midi);
  const inScale = scale
    .filter((note) => Note.chroma(note) === chroma)
    .map((note) => Note.pitchClass(note))
    .sort((a, b) => Note.accidentals(a).length - Note.accidentals(b).length)
    .find((note) => Note.accidentals(note).length < 2);
  if (inScale !== undefined) {
    // B♯ and C♭ sit in the octave next to the one MIDI counts in.
    const octave = Math.floor(midi / 12) - 1;
    for (const o of [octave, octave - 1, octave + 1]) {
      const note = `${inScale}${o}`;
      if (Note.midi(note) === midi) return note;
    }
  }
  const sharps = scale.some((note) => Note.accidentals(note).includes("#"));
  return Midi.midiToNoteName(midi, { sharps });
}
