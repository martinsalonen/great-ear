import {
  DEGREE_INFO,
  keyNote,
  midiOf,
  nearestPlace,
  placeNote,
  resolution,
  type Degree,
  type DegreeQuestion,
  type Place,
  type Voicing,
} from "./degrees";
import type { NoteEvent } from "./schedule";

/**
 * What the scale-degree exercise plays (#153): the cadence that sets the
 * key, the note asked, and after an answer the note settling on the tonic.
 * Times are in seconds from the start of each playback.
 */

/**
 * A path to do plays at about 109 beats a minute: the note asked is a
 * quarter note, and when more than one step follows, they go in eighth
 * notes, so the path is heard as one phrase that lands on do ("so — la ti
 * do"). A path of two notes, such as ti do, is two quarter notes.
 */
export const QUARTER = 0.55;
export const EIGHTH = QUARTER / 2;
/**
 * How long a note sounds within its beat: nearly all of it, and the
 * piano's release carries it into the next, so the steps join up.
 */
export const LEGATO = 0.96;
/** The do a path ends on rings on, briefly. */
export const LAST_STEP_DURATION = 0.8;
/** The silence between the two paths compared. */
export const COMPARE_GAP = 0.6;

/**
 * The cadence plays a little slower than the path, at 100 beats a minute,
 * so each chord registers: a chord a beat, the last, the tonic, two beats
 * to settle the key, then half a beat's pause before the note asked. Quick
 * enough to hear before every question.
 */
export const CHORD_SPACING = 0.6;
/** How long each chord but the last sounds. */
export const CHORD_DURATION = CHORD_SPACING * LEGATO;
export const LAST_CHORD_DURATION = 2 * CHORD_SPACING;
/** The silence between the cadence and the note. */
export const NOTE_GAP = CHORD_SPACING / 2;
/** How long the note asked sounds: long enough to take in, no longer. */
export const NOTE_DURATION = 1;
/**
 * How hard each note of a chord is struck: four notes together, so each
 * softer than a single note, and the chords stay behind the note asked.
 */
export const CHORD_VELOCITY = 0.5;

/**
 * The cadence I–IV–V7–I, as intervals above the tonic and octaves to move
 * them by. The bass plays each chord's root an octave below; the three
 * upper voices move as little as they can, as a pianist would play it.
 * Each voicing puts a different note on top (so, do or mi), so the note
 * asked isn't always the same distance from the last chord's top note. The
 * V7 leaves out its 5th (re), as is usual with four voices; its 7th (fa)
 * is what pulls hardest to the tonic.
 */
const CADENCE: Record<Voicing, readonly (readonly [string, number])[][]> = {
  // Top note so: do mi so, do fa la, ti fa so, do mi so.
  0: [
    [
      ["1P", 0],
      ["3M", 0],
      ["5P", 0],
    ],
    [
      ["1P", 0],
      ["4P", 0],
      ["6M", 0],
    ],
    [
      ["7M", -1],
      ["4P", 0],
      ["5P", 0],
    ],
    [
      ["1P", 0],
      ["3M", 0],
      ["5P", 0],
    ],
  ],
  // Top note do: mi so do, fa la do, fa so ti, mi so do.
  1: [
    [
      ["3M", 0],
      ["5P", 0],
      ["1P", 1],
    ],
    [
      ["4P", 0],
      ["6M", 0],
      ["1P", 1],
    ],
    [
      ["4P", 0],
      ["5P", 0],
      ["7M", 0],
    ],
    [
      ["3M", 0],
      ["5P", 0],
      ["1P", 1],
    ],
  ],
  // Top note mi: so do mi, la do fa, so ti fa, so do mi.
  2: [
    [
      ["5P", 0],
      ["1P", 1],
      ["3M", 1],
    ],
    [
      ["6M", 0],
      ["1P", 1],
      ["4P", 1],
    ],
    [
      ["5P", 0],
      ["7M", 0],
      ["4P", 1],
    ],
    [
      ["5P", 0],
      ["1P", 1],
      ["3M", 1],
    ],
  ],
};

/** The bass of each chord: do, fa, so, do, an octave below the tonic. */
const BASS = ["1P", "4P", "5P", "1P"] as const;

function event(
  note: string,
  time: number,
  duration: number,
  velocity?: number,
): NoteEvent {
  const base = { note, midi: midiOf(note), time, duration };
  return velocity === undefined ? base : { ...base, velocity };
}

/** The cadence I–IV–V7–I in the question's key and voicing. */
export function cadenceEvents(
  question: Pick<DegreeQuestion, "tonic" | "voicing">,
): NoteEvent[] {
  const { tonic, voicing } = question;
  return CADENCE[voicing].flatMap((chord, index) => {
    const time = index * CHORD_SPACING;
    const duration =
      index === BASS.length - 1 ? LAST_CHORD_DURATION : CHORD_DURATION;
    const bass = keyNote(tonic, BASS[index] ?? "1P", -1);
    return [
      bass,
      ...chord.map(([interval, octave]) => keyNote(tonic, interval, octave)),
    ].map((note) => event(note, time, duration, CHORD_VELOCITY));
  });
}

/** When the note starts after a cadence. */
export const NOTE_START =
  (BASS.length - 1) * CHORD_SPACING + LAST_CHORD_DURATION + NOTE_GAP;

/**
 * The question: the cadence, then the note; or the note alone, when the
 * key is already set (the cadence plays only on a key change).
 */
export function questionEvents(
  question: DegreeQuestion,
  withCadence: boolean,
): NoteEvent[] {
  if (!withCadence) return [event(question.note, 0, NOTE_DURATION)];
  return [
    ...cadenceEvents(question),
    event(question.note, NOTE_START, NOTE_DURATION),
  ];
}

/**
 * A note of the key while it sounds, for the keyboard to light up with its
 * degree's name.
 */
export interface Shown {
  midi: number;
  degree: Degree;
  start: number;
  end: number;
}

/** What to play, and which keys to light up when. */
export interface Playback {
  events: NoteEvent[];
  shown: Shown[];
}

/** Places played one after another, `start` seconds in, each shown. */
function steps(
  tonic: DegreeQuestion["tonic"],
  places: readonly Place[],
  start: number,
): Playback {
  const events: NoteEvent[] = [];
  const shown: Shown[] = [];
  // After the first note, eighths when more than one step follows.
  const step = places.length > 2 ? EIGHTH : QUARTER;
  places.forEach((place, index) => {
    const time = index === 0 ? start : start + QUARTER + (index - 1) * step;
    const last = index === places.length - 1;
    const beat = index === 0 ? QUARTER : step;
    const duration = last ? LAST_STEP_DURATION : beat * LEGATO;
    const note = placeNote(tonic, place);
    events.push(event(note, time, duration));
    shown.push({
      midi: midiOf(note),
      degree: place.degree,
      start: time,
      end: time + duration,
    });
  });
  return { events, shown };
}

/**
 * After an answer: the note asked, settling on the nearest do one scale
 * step at a time (degrees.ts, `resolution`).
 */
export function resolutionPlayback(
  tonic: DegreeQuestion["tonic"],
  place: Place,
): Playback {
  return steps(tonic, resolution(place), 0);
}

/**
 * The reply to a right answer: the note named, once on its own, ties the
 * sound to its name. Then, with the path on, the path from it a quarter
 * note later: "so | so — la ti do". The first note holds until the path
 * starts, so it doesn't cut off into silence. A do is "do | do".
 */
export function rightAnswerPlayback(
  tonic: DegreeQuestion["tonic"],
  place: Place,
  withPath: boolean,
): Playback {
  const note = placeNote(tonic, place);
  // With the path, held until the path starts on the same note, so it
  // carries on into it instead of cutting off.
  const duration = withPath ? QUARTER : QUARTER * LEGATO;
  const own: Playback = {
    events: [event(note, 0, duration)],
    shown: [
      { midi: midiOf(note), degree: place.degree, start: 0, end: duration },
    ],
  };
  if (!withPath) return own;
  const path = steps(tonic, resolution(place), QUARTER);
  return {
    events: [...own.events, ...path.events],
    shown: [...own.shown, ...path.shown],
  };
}

/**
 * After a wrong answer: the path to do of the degree chosen (from where
 * it's nearest the note asked), a pause, then the path of the note asked,
 * so the two can be heard side by side and it ends on the right answer, as
 * the interval exercise's comparison does. No chords: the key is already
 * set, and the paths themselves end on do. `chosenSteps` says how many of
 * the notes shown are the choice's.
 */
export function comparisonPlayback(
  question: DegreeQuestion,
  chosen: Degree,
): Playback & { chosenSteps: number } {
  const { tonic } = question;
  const chosenPlace = nearestPlace(tonic, chosen, midiOf(question.note));
  const first = steps(tonic, resolution(chosenPlace), 0);
  const end = Math.max(...first.events.map((e) => e.time + e.duration));
  const second = steps(tonic, resolution(question.place), end + COMPARE_GAP);
  return {
    events: [...first.events, ...second.events],
    shown: [...first.shown, ...second.shown],
    chosenSteps: first.shown.length,
  };
}

/** The syllable a lit key shows: "ti". */
export function shownName(shown: Pick<Shown, "degree">): string {
  return DEGREE_INFO[shown.degree].syllable;
}
