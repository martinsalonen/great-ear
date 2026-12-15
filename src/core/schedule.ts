import { Note } from "tonal";
import {
  intervalQuestion,
  type IntervalName,
  type IntervalQuestion,
} from "./intervals";

/** One note for the audio layer to play. Times are in seconds. */
export interface NoteEvent {
  /** Scientific pitch notation, spelled for the key, e.g. "E#5". */
  note: string;
  /**
   * The same pitch as a MIDI note number (middle C is 60). The audio layer
   * plays this, so it never has to parse spellings like E♯ or C♭.
   */
  midi: number;
  /** Start, relative to when playback begins. */
  time: number;
  duration: number;
  /**
   * How hard the note is struck, from 0 to 1, if not the piano's default.
   * Notes played together are struck softer, so the sum isn't louder.
   */
  velocity?: number;
}

/** How long the first note of a melodic interval sounds. */
export const NOTE_DURATION = 0.8;
/** How long the second sounds: a little longer, as nothing follows it. */
export const SECOND_NOTE_DURATION = 0.9;
/** Time from the start of one note to the start of the next. */
export const NOTE_SPACING = 0.93;

/** How long the two notes of a harmonic interval sound together. */
export const HARMONIC_DURATION = 1.5;

/** How hard each of two notes played together is struck. */
export const HARMONIC_VELOCITY = 0.7;

/**
 * What of an interval to play: both notes, as the question does, or only
 * the note it lands on, as the short reply to a right answer.
 */
export type Playback = "interval" | "landing";

/**
 * How long the note a right answer plays sounds: longer than a question's
 * notes, so it rings for a moment.
 */
export const LANDING_DURATION = 1;

/**
 * A melodic interval: one note after the other. Ascending plays the lower
 * note first, descending the higher one.
 */
export function melodicEvents(question: IntervalQuestion): NoteEvent[] {
  const { root, top, direction } = question;
  const [first, second] = direction === "ascending" ? [root, top] : [top, root];
  return [
    { note: first, midi: midi(first), time: 0, duration: NOTE_DURATION },
    {
      note: second,
      midi: midi(second),
      time: NOTE_SPACING,
      duration: SECOND_NOTE_DURATION,
    },
  ];
}

/**
 * A harmonic interval: both notes together, the lower one first in the
 * list, held a little longer than a melodic note, and struck a little
 * softer.
 */
export function harmonicEvents(question: IntervalQuestion): NoteEvent[] {
  return [question.root, question.top].map((note) => ({
    note,
    midi: midi(note),
    time: 0,
    duration: HARMONIC_DURATION,
    velocity: HARMONIC_VELOCITY,
  }));
}

/**
 * The note an interval lands on, alone: the second note played,
 * so the top one going up and the root going down, and the top one of two
 * played together.
 */
export function landingEvents(question: IntervalQuestion): NoteEvent[] {
  const { root, top, direction } = question;
  const note = direction === "descending" ? root : top;
  return [{ note, midi: midi(note), time: 0, duration: LANDING_DURATION }];
}

/** The events for a question, however it's played. */
export function questionEvents(
  question: IntervalQuestion,
  playback: Playback = "interval",
): NoteEvent[] {
  if (playback === "landing") return landingEvents(question);
  return question.direction === "harmonic"
    ? harmonicEvents(question)
    : melodicEvents(question);
}

/** The silence between two intervals played one after the other. */
export const COMPARE_PAUSE = 0.8;

/** One interval within a longer playback, and when it sounds. */
export interface Part {
  question: IntervalQuestion;
  /** When its first note starts. */
  start: number;
  /** When its last note has ended. */
  end: number;
}

/**
 * Several intervals one after another, each played as a question would be,
 * with a pause between the end of one and the start of the next. Returns
 * the notes, and when each interval starts and ends, so the app can say
 * which one is sounding.
 */
export function sequenceEvents(
  questions: readonly IntervalQuestion[],
  pause = COMPARE_PAUSE,
  playback: Playback = "interval",
): { events: NoteEvent[]; parts: Part[] } {
  const events: NoteEvent[] = [];
  const parts: Part[] = [];
  let start = 0;
  for (const question of questions) {
    const own = questionEvents(question, playback);
    const length = Math.max(...own.map((e) => e.time + e.duration));
    events.push(...own.map((e) => ({ ...e, time: start + e.time })));
    parts.push({ question, start, end: start + length });
    start += length + pause;
  }
  return { events, parts };
}

/** A note on the keyboard: its spelling, for its name, and its key. */
export type KeyNote = Pick<NoteEvent, "note" | "midi">;

/**
 * What a keyboard shows from `time` on in a playback (#22): the notes of
 * the interval sounding that have started, or, once it's all over, null:
 * back to whatever the page shows at rest.
 */
export interface KeyStep {
  time: number;
  notes: KeyNote[] | null;
}

/**
 * When the keys change as intervals play one after another: each key
 * lights as its note starts and stays lit to the end of its interval, so a
 * melodic one builds up in the order heard and a harmonic one lights at
 * once. The keys go dark in the pause between two intervals, so a
 * comparison shows each on its own.
 */
export function keySteps(parts: readonly Part[]): KeyStep[] {
  const steps: KeyStep[] = [];
  parts.forEach((part, index) => {
    const events = questionEvents(part.question);
    const notes: KeyNote[] = [];
    for (const time of new Set(events.map((e) => e.time))) {
      for (const { note, midi } of events.filter((e) => e.time === time)) {
        notes.push({ note, midi });
      }
      steps.push({ time: part.start + time, notes: [...notes] });
    }
    steps.push({ time: part.end, notes: index < parts.length - 1 ? [] : null });
  });
  return steps;
}

/**
 * After a wrong answer: the interval chosen, from the same root and in the
 * same direction as the one asked, then the one asked, so the comparison
 * ends on the right answer.
 */
export function comparison(
  asked: IntervalQuestion,
  chosen: IntervalName,
): IntervalQuestion[] {
  return [intervalQuestion(asked.root, chosen, asked.direction, true), asked];
}

function midi(note: string): number {
  const number = Note.midi(note);
  if (number === null) throw new RangeError(`not a note: ${note}`);
  return number;
}
