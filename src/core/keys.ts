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
 * The black keys' usual names in a key with no sharps or flats, such as C
 * major or A minor, by pitch class: what most musicians expect there, G♯
 * as A minor's leading note among them, rather than all flats.
 */
const PLAIN_KEY_BLACKS: Record<number, string> = {
  1: "C#",
  3: "Eb",
  6: "F#",
  8: "G#",
  10: "Bb",
};

/**
 * A key's note with its octave, spelled for the key being practised: as
 * the scale spells it, E♯ included. A note outside the scale takes the
 * key's side: sharps in a key with sharps, flats in a key with flats, and
 * in a key with neither, the usual names (PLAIN_KEY_BLACKS). "F#4" for
 * MIDI 66 in D major and in C major, "Gb4" in B♭ major. Never a double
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
  const marks = scale.map((note) => Note.accidentals(note)).join("");
  const plain = PLAIN_KEY_BLACKS[chroma];
  if (marks === "" && plain !== undefined) {
    return Note.enharmonic(Midi.midiToNoteName(midi), plain);
  }
  return Midi.midiToNoteName(midi, { sharps: marks.includes("#") });
}
