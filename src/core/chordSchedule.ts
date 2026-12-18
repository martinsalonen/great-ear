import {
  midiOf,
  questionNotes,
  type ChordQuality,
  type ChordQuestion,
  type ChordSound,
} from "./chords";
import type { KeyNote, KeyStep, NoteEvent } from "./schedule";

/**
 * What the chords exercise plays (#161). Times are in seconds from the
 * start of each playback.
 */

/** How long a chord played together sounds. */
export const CHORD_DURATION = 1.1;
/**
 * How hard each note of a chord is struck: three or four notes together,
 * so each softer than a single note, and the sum isn't louder.
 */
export const CHORD_VELOCITY = 0.55;
/** Broken: the time from one note to the next, each held on. */
export const BROKEN_SPACING = 0.35;
/** Broken: the pause after the last note before the chord together. */
export const BROKEN_GAP = 0.25;
/** The silence between two chords compared. */
export const COMPARE_GAP = 0.6;

function note(name: string, time: number, duration: number): NoteEvent {
  return {
    note: name,
    midi: midiOf(name),
    time,
    duration,
    velocity: CHORD_VELOCITY,
  };
}

/** The notes together, `start` seconds in. */
function together(notes: readonly string[], start: number): NoteEvent[] {
  return notes.map((n) => note(n, start, CHORD_DURATION));
}

/**
 * The notes one after another from the lowest, each held until the chord,
 * then together: each note can be heard, then the whole sound.
 */
function broken(notes: readonly string[], start: number): NoteEvent[] {
  const chordAt =
    start + (notes.length - 1) * BROKEN_SPACING + BROKEN_SPACING + BROKEN_GAP;
  return [
    ...notes.map((n, i) => {
      const time = start + i * BROKEN_SPACING;
      return note(n, time, chordAt - time);
    }),
    ...together(notes, chordAt),
  ];
}

/** When a playback has finished sounding. */
export function endOf(events: readonly NoteEvent[]): number {
  return Math.max(0, ...events.map((e) => e.time + e.duration));
}

/** A chord's notes as the sound says: together, or broken then together. */
export function chordEvents(
  notes: readonly string[],
  sound: ChordSound,
  start = 0,
): NoteEvent[] {
  return sound === "broken" ? broken(notes, start) : together(notes, start);
}

/**
 * One chord in a playback (#23): its quality, its notes lowest first, how
 * it's played, and when it starts and has finished sounding. The page
 * says which chord is sounding, and the keyboard lights its keys, from
 * these.
 */
export interface ChordPart {
  quality: ChordQuality;
  notes: readonly string[];
  sound: ChordSound;
  start: number;
  end: number;
}

type Chord = Pick<ChordPart, "quality" | "notes" | "sound">;

/** A quality in the question's root, inversion and octave, played so. */
function inPlace(
  question: ChordQuestion,
  quality: ChordQuality = question.quality,
  sound: ChordSound = question.sound,
): Chord {
  return { quality, notes: questionNotes(question, quality), sound };
}

/** Chords one after another, with a pause between each. */
function inTurn(chords: readonly Chord[]): ChordPart[] {
  const parts: ChordPart[] = [];
  let start = 0;
  for (const chord of chords) {
    const end = endOf(chordEvents(chord.notes, chord.sound, start));
    parts.push({ ...chord, start, end });
    start = end + COMPARE_GAP;
  }
  return parts;
}

/** The notes that play the chords. */
export function eventsOf(parts: readonly ChordPart[]): NoteEvent[] {
  return parts.flatMap((part) =>
    chordEvents(part.notes, part.sound, part.start),
  );
}

/** The question, as it's played. */
export function questionParts(question: ChordQuestion): ChordPart[] {
  return inTurn([inPlace(question)]);
}

/**
 * The reply to a right answer: the chord named, once, together, so the
 * sound is tied to its name, as the interval page replies with the note an
 * interval lands on. Short even after a broken question.
 */
export function rightAnswerParts(question: ChordQuestion): ChordPart[] {
  return inTurn([inPlace(question, question.quality, "together")]);
}

/** Another quality in the question's place and sound: tapping an answer. */
export function qualityParts(
  question: ChordQuestion,
  quality: ChordQuality,
): ChordPart[] {
  return inTurn([inPlace(question, quality)]);
}

/**
 * After a wrong answer (#161's review): the chord chosen, then the chord
 * asked, in the question's root, inversion and octave, as heard; then, if
 * that was together, both again broken, so the note that differs can be
 * picked out. It ends on the chord asked.
 */
export function comparisonParts(
  question: ChordQuestion,
  chosen: ChordQuality,
): ChordPart[] {
  const heard = [inPlace(question, chosen), inPlace(question)];
  if (question.sound === "broken") return inTurn(heard);
  return inTurn([
    ...heard,
    inPlace(question, chosen, "broken"),
    inPlace(question, question.quality, "broken"),
  ]);
}

/**
 * A new quality's introduction in the course (#161): the quality it's
 * closest to, then the new one, from the question's root, inversion and
 * octave, each broken then together. It isn't a question.
 */
export function introParts(
  question: ChordQuestion,
  from: ChordQuality,
  added: ChordQuality,
): ChordPart[] {
  return inTurn([
    inPlace(question, from, "broken"),
    inPlace(question, added, "broken"),
  ]);
}

/**
 * When the keys change as chords play (#23): each key lights as its note
 * first sounds and stays lit to the end of its chord, so a broken chord
 * builds up in the order heard and one played together lights at once.
 * The keys go dark in the pause between two chords, so a comparison shows
 * each on its own, and once it's all over, back to whatever the page shows
 * at rest (null).
 */
export function keySteps(parts: readonly ChordPart[]): KeyStep[] {
  const steps: KeyStep[] = [];
  parts.forEach((part, index) => {
    const events = chordEvents(part.notes, part.sound, part.start);
    const notes: KeyNote[] = [];
    for (const time of new Set(events.map((e) => e.time))) {
      const added = events.filter(
        (e) => e.time === time && !notes.some((n) => n.midi === e.midi),
      );
      // A broken chord's notes struck again together light nothing new.
      if (added.length === 0) continue;
      notes.push(...added.map(({ note, midi }) => ({ note, midi })));
      steps.push({ time, notes: [...notes] });
    }
    steps.push({
      time: part.end,
      notes: index < parts.length - 1 ? [] : null,
    });
  });
  return steps;
}

/**
 * The chord sounding at a moment, if any: none in the pause between two
 * chords or once it's all over. Each change of the keys names its chord
 * again with it (#23's review), so if Tone.js drops one change, coming
 * over 0.25 s late, the next puts the keys and the name right together.
 */
export function partAt(
  parts: readonly ChordPart[],
  time: number,
): ChordPart | null {
  return parts.find((part) => part.start <= time && time < part.end) ?? null;
}
