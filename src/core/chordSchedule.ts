import {
  midiOf,
  questionNotes,
  type ChordQuality,
  type ChordQuestion,
  type ChordSound,
} from "./chords";
import type { NoteEvent } from "./schedule";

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

/** The question, as it's played. */
export function questionEvents(question: ChordQuestion): NoteEvent[] {
  return chordEvents(questionNotes(question), question.sound);
}

/**
 * The reply to a right answer: the chord named, once, together, so the
 * sound is tied to its name, as the interval page replies with the note an
 * interval lands on. Short even after a broken question.
 */
export function rightAnswerEvents(question: ChordQuestion): NoteEvent[] {
  return chordEvents(questionNotes(question), "together");
}

/** Another quality in the question's place and sound: tapping an answer. */
export function qualityEvents(
  question: ChordQuestion,
  quality: ChordQuality,
): NoteEvent[] {
  return chordEvents(questionNotes(question, quality), question.sound);
}

/**
 * Two chords one after the other, each in the given sound, a pause
 * between, starting at `start`.
 */
function pair(
  first: readonly string[],
  second: readonly string[],
  sound: ChordSound,
  start: number,
): NoteEvent[] {
  const a = chordEvents(first, sound, start);
  return [...a, ...chordEvents(second, sound, endOf(a) + COMPARE_GAP)];
}

/**
 * After a wrong answer (#161's review): the chord chosen, then the chord
 * asked, in the question's root, inversion and octave, as heard; then, if
 * that was together, both again broken, so the note that differs can be
 * picked out. It ends on the chord asked.
 */
export function comparisonEvents(
  question: ChordQuestion,
  chosen: ChordQuality,
): NoteEvent[] {
  const mine = questionNotes(question, chosen);
  const asked = questionNotes(question);
  const heard = pair(mine, asked, question.sound, 0);
  if (question.sound === "broken") return heard;
  return [...heard, ...pair(mine, asked, "broken", endOf(heard) + COMPARE_GAP)];
}

/**
 * A new quality's introduction in the course (#161): the quality it's
 * closest to, then the new one, from the question's root, inversion and
 * octave, each broken then together. It isn't a question.
 */
export function introEvents(
  question: ChordQuestion,
  from: ChordQuality,
  added: ChordQuality,
): NoteEvent[] {
  return pair(
    questionNotes(question, from),
    questionNotes(question, added),
    "broken",
    0,
  );
}
