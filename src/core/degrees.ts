import { Note } from "tonal";
import { TONICS, pickOther, type Tonic } from "./intervals";

/**
 * Scale degrees in a major key, for functional ear training (#153): a
 * cadence sets the key, then one note plays, and you name where it sits in
 * the key. 1 is the key's home note, the tonic.
 */

export const DEGREES = [1, 2, 3, 4, 5, 6, 7] as const;

export type Degree = (typeof DEGREES)[number];

/**
 * Each degree's movable-do syllable (do is always the tonic, whatever the
 * key) and its interval above the tonic, which Tonal spells for the key.
 */
export const DEGREE_INFO: Record<
  Degree,
  { syllable: string; interval: string }
> = {
  1: { syllable: "do", interval: "1P" },
  2: { syllable: "re", interval: "2M" },
  3: { syllable: "mi", interval: "3M" },
  4: { syllable: "fa", interval: "4P" },
  5: { syllable: "so", interval: "5P" },
  6: { syllable: "la", interval: "6M" },
  7: { syllable: "ti", interval: "7M" },
};

/** A degree's name on its answer: "7 ti". */
export function degreeLabel(degree: Degree): string {
  return `${degree} ${DEGREE_INFO[degree].syllable}`;
}

/**
 * What a first session asks: the tonic chord's notes, do, mi and so. They
 * are the most stable notes of the key and clearly different from each
 * other, so they're the gentlest start. The others are switched on in the
 * settings.
 */
export const STARTING_DEGREES: readonly Degree[] = [1, 3, 5];

/** At least two degrees are asked, or there would be nothing to tell apart. */
export const MIN_DEGREES = 2;

/**
 * Which octave a note is in, against the tonic: -1 the octave below it, 0
 * from the tonic up to its 7th. A path to do can also end on the do of the
 * octave above: 1.
 */
export type Octave = -1 | 0 | 1;

/** One note of the key: a degree in one octave. */
export interface Place {
  degree: Degree;
  octave: Octave;
}

/**
 * Every note of the key's two octaves around the tonic: each degree in the
 * octave below it and the octave from it up. A question asks one of them,
 * in the question octave (`questionPlace`); a degree chosen to compare
 * plays wherever it's nearest.
 */
export const PLACES: readonly Place[] = ([-1, 0] as const).flatMap((octave) =>
  DEGREES.map((degree) => ({ degree, octave })),
);

/**
 * The tonic's own note: from G3 up to F♯4, so the octave below it and the
 * one above stay within the piano's samples.
 */
export function tonicNote(tonic: Tonic): string {
  return `${tonic}${TONICS.indexOf(tonic) < TONICS.indexOf("G") ? 4 : 3}`;
}

/** Moves a note by whole octaves. */
function byOctaves(note: string, octaves: number): string {
  if (octaves === 0) return note;
  const moved = Note.transpose(
    note,
    `${octaves > 0 ? "" : "-"}${Math.abs(octaves) * 7 + 1}P`,
  );
  if (!moved) throw new RangeError(`can't move ${note}`);
  return moved;
}

/**
 * A note of the key, spelled for it: in F♯ major the 7th is E♯, not F.
 * `interval` is above the tonic, `octave` moves it by octaves.
 */
export function keyNote(tonic: Tonic, interval: string, octave = 0): string {
  const note = Note.transpose(tonicNote(tonic), interval);
  if (!note) throw new RangeError(`can't spell ${interval} in ${tonic}`);
  return byOctaves(note, octave);
}

/** The note a degree has in an octave of the key. */
export function placeNote(tonic: Tonic, place: Place): string {
  return keyNote(tonic, DEGREE_INFO[place.degree].interval, place.octave);
}

/** A note's MIDI number (middle C is 60). */
export function midiOf(note: string): number {
  const midi = Note.midi(note);
  if (midi === null) throw new RangeError(`not a note: ${note}`);
  return midi;
}

/** The cadence's three voicings, by their top note: so, do or mi. */
export const VOICINGS = [0, 1, 2] as const;

export type Voicing = (typeof VOICINGS)[number];

/** One question: the key, the note asked, and how the cadence is voiced. */
export interface DegreeQuestion {
  tonic: Tonic;
  place: Place;
  /** The note, spelled for the key, e.g. "E#5". */
  note: string;
  voicing: Voicing;
}

/** Calls `random` and checks it returned a number in [0, 1). */
function draw(random: () => number): number {
  const value = random();
  if (!(value >= 0 && value < 1)) {
    throw new RangeError("random() must return a number in [0, 1)");
  }
  return value;
}

/** One of the items, at random. */
function pick<T>(items: readonly T[], random: () => number): T {
  const picked = items[Math.floor(draw(random) * items.length)];
  if (picked === undefined) throw new RangeError("nothing to pick");
  return picked;
}

/**
 * The octave every question's note sounds in, whatever the key: G3 up to
 * F♯4, the same octave the tonic is in. Each degree falls somewhere in it,
 * so across keys every degree can be any of its 12 notes, and how high or
 * low a note sounds says nothing about which degree it is (#154's review:
 * with a fixed octave against the tonic, the lowest notes could only be
 * do and the highest only so). The tonic moves within the same octave, so
 * a degree still sounds above the tonic in some keys and below it in
 * others.
 */
export const QUESTION_LOW = "G3";
export const QUESTION_HIGH = "F#4";

/** Where a degree falls in the question octave, in a key. */
export function questionPlace(tonic: Tonic, degree: Degree): Place {
  const above: Place = { degree, octave: 0 };
  return midiOf(placeNote(tonic, above)) > midiOf(QUESTION_HIGH)
    ? { degree, octave: -1 }
    : above;
}

/**
 * A question in the key: one of `degrees`, where it falls in the question
 * octave. The cadence voicing is picked at random, so its top note isn't
 * always the same distance from the note. The degree asked just before
 * (`previous`) isn't asked again straight away, unless there are only two
 * to pick from: then a repeat is as likely as a change, so the answer
 * can't be worked out from the last one.
 */
export function degreeQuestion(
  tonic: Tonic,
  degrees: readonly Degree[],
  random: () => number = Math.random,
  previous?: Degree,
): DegreeQuestion {
  if (degrees.length === 0) throw new RangeError("no degrees to ask");
  const choices =
    previous !== undefined && degrees.length > MIN_DEGREES
      ? degrees.filter((degree) => degree !== previous)
      : degrees;
  const degree = pick(choices, random);
  const place = questionPlace(tonic, degree);
  return {
    tonic,
    place,
    note: placeNote(tonic, place),
    voicing: pick(VOICINGS, random),
  };
}

/** A new key at random, never the current one. */
export function otherTonic(
  current: Tonic | undefined,
  random: () => number = Math.random,
): Tonic {
  return pickOther<Tonic | undefined>(TONICS, current, random) ?? "C";
}

/**
 * The path from a note to the nearest do, one scale step at a time, for
 * the learner to listen back to and sing: re, mi and fa step down to do
 * (fa mi re do); so, la and ti step up to the do above (so la ti do), as
 * most functional ear-training methods do. So is as near one do as the
 * other; going up through ti, the leading note, is the stronger pull. It's
 * a pattern to sing, not a claim about how each note must resolve: that
 * depends on the music around it. A do is already home: its path is
 * itself. Returns the places in order, starting with the note.
 */
export function resolution(place: Place): Place[] {
  const { degree, octave } = place;
  if (degree === 1) return [place];
  if (degree <= 4) {
    return DEGREES.filter((d) => d <= degree)
      .reverse()
      .map((d) => ({ degree: d, octave }));
  }
  return [
    ...DEGREES.filter((d) => d >= degree).map((d) => ({ degree: d, octave })),
    { degree: 1, octave: (octave + 1) as Octave },
  ];
}

/**
 * The place of a degree nearest to a note: where a degree you chose is
 * played, to compare it with the note asked, so the difference between
 * them is as small as it really is. Hearing ti (B4) and choosing do
 * compares it with C5, a semitone away. Any octave whose note stays within
 * the key's range will do, the do above included. On a tie, the lower one.
 */
export function nearestPlace(
  tonic: Tonic,
  degree: Degree,
  midi: number,
): Place {
  const { low, high } = keyRange(tonic);
  const places = ([-1, 0, 1] as const)
    .map((octave) => ({ degree, octave }))
    .filter((p) => {
      const note = midiOf(placeNote(tonic, p));
      return note >= low && note <= high;
    });
  const distance = (p: Place) => Math.abs(midiOf(placeNote(tonic, p)) - midi);
  return places.reduce((best, p) => (distance(p) < distance(best) ? p : best));
}

/**
 * The lowest and highest notes a question in the key can use, its path to
 * do included, as MIDI: the do an octave below the tonic to the do above.
 */
export function keyRange(tonic: Tonic): { low: number; high: number } {
  const midis = PLACES.flatMap((p) =>
    resolution(p).map((step) => midiOf(placeNote(tonic, step))),
  );
  return { low: Math.min(...midis), high: Math.max(...midis) };
}
