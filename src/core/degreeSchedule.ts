import { ChordType, Interval } from "tonal";
import {
  DEGREE_INFO,
  keyNote,
  midiOf,
  nearestPlace,
  placeNote,
  questionPlace,
  resolution,
  type Degree,
  type DegreeQuestion,
  type Place,
  type DegreeScale,
  type Voicing,
} from "./degrees";
import type { NoteEvent } from "./schedule";

/**
 * What the scale-degree exercise plays (#153, #155): the chords that set
 * the key, the note asked, and after an answer the note settling on the tonic.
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
 * A chord of the progression that sets the key: its root and three upper
 * notes, as intervals above the tonic, and how many beats it lasts if not
 * one (the last chord always lasts two).
 */
interface Chord {
  root: string;
  upper: readonly [string, string, string];
  beats?: number;
}

/** An interval within the octave: "4P" for "11P", "1P" for "8P". */
function simple(interval: string): string {
  const reduced = Interval.simplify(interval);
  return reduced === "8P" ? "1P" : reduced;
}

/**
 * A chord on a note of the key: `root` is its interval above the tonic,
 * `type` Tonal's chord type ("M" major, "m" minor, "7" dominant 7th), and
 * Tonal gives its notes. A 7th chord leaves out its 5th, as is usual with
 * four voices, so there are always three upper notes: V7 is ti, fa and so,
 * and its 7th (fa) pulls hardest to the tonic, with ti, the leading note.
 */
function chord(root: string, type: "M" | "m" | "7"): Chord {
  const { intervals } = ChordType.get(type);
  const notes = type === "7" ? intervals.filter((i) => i !== "5P") : intervals;
  const [first, second, third, ...rest] = notes.map((i) =>
    simple(Interval.add(root, i) ?? ""),
  );
  if (!first || !second || !third || rest.length) {
    throw new RangeError(`not three notes: ${type} on ${root}`);
  }
  return { root, upper: [first, second, third] };
}

const I = chord("1P", "M");
const i = chord("1P", "m");
const IV = chord("4P", "M");
const iv = chord("4P", "m");
const V7 = chord("5P", "7");
const bVII = chord("7m", "M");
const II = chord("2M", "M");
const bII = chord("2m", "M");
/** Phrygian's chord on the 7th is minor: te ra fa. */
const bvii = chord("7m", "m");

/**
 * The chords that set each group's key (#155), all five beats long, so the
 * note asked always comes at the same moment.
 *
 * Major and minor keys end V7–I: the leading note, ti, is what makes the
 * tonic sound like home. The minor groups keep it even where ♭7 te is an
 * answer (Minor, Minor pentatonic, Blues): the chords set home, the scale
 * gives the notes that can be asked. Without it, i–♭VI–♭VII–i would be
 * vi–IV–V–vi in the relative major, and C could sound like home in A
 * minor.
 *
 * The modes use the chords that give them their colour (Open Music
 * Theory's modal schemas): Dorian's major IV, Mixolydian's ♭VII, Lydian's
 * II, Phrygian's ♭II. Each mode shares its notes with a major key, so the
 * tonic stays in the bass under every chord (`PEDAL`) to keep it home.
 */
export const PROGRESSIONS: Record<DegreeScale, readonly Chord[]> = {
  major: [I, IV, V7, I],
  chromatic: [I, IV, V7, I],
  "major-pentatonic": [I, IV, V7, I],
  minor: [i, iv, V7, i],
  "harmonic-minor": [i, iv, V7, i],
  "minor-pentatonic": [i, iv, V7, i],
  blues: [i, iv, V7, i],
  "melodic-minor": [i, IV, V7, i],
  mixolydian: [I, bVII, IV, I],
  dorian: [i, { ...IV, beats: 2 }, i],
  lydian: [I, { ...II, beats: 2 }, I],
  phrygian: [i, bII, bvii, i],
};

/** The groups whose bass holds the tonic under every chord. */
export const PEDAL: ReadonlySet<DegreeScale> = new Set([
  "mixolydian",
  "dorian",
  "lydian",
  "phrygian",
]);

/** How long the chords last, in beats: the same for every group. */
const BEATS = 5;

/**
 * The upper notes of each chord, as notes. The first chord is the tonic
 * chord with so, do or mi on top, depending on the voicing; after it, each
 * voice moves as little as it can, as a pianist would play it: the
 * placement with the least movement in all, then the smallest single
 * move.
 */
function voiceLead(
  tonic: string,
  chords: readonly Chord[],
  voicing: Voicing,
): string[][] {
  const [first, ...rest] = chords;
  if (!first) return [];
  const [root, third, fifth] = first.upper;
  const opening: [string, number][][] = [
    [
      [root, 0],
      [third, 0],
      [fifth, 0],
    ],
    [
      [third, 0],
      [fifth, 0],
      [root, 1],
    ],
    [
      [fifth, 0],
      [root, 1],
      [third, 1],
    ],
  ];
  const start = (opening[voicing] ?? []).map(([interval, octave]) =>
    keyNote(tonic, interval, octave),
  );
  const result = [start];
  let previous = start.map(midiOf);
  for (const chord of rest) {
    const options = chord.upper.map((interval) =>
      [-1, 0, 1, 2].map((octave) => keyNote(tonic, interval, octave)),
    );
    let best: string[] = [];
    let bestCost = [Infinity, Infinity];
    for (const a of options[0] ?? []) {
      for (const b of options[1] ?? []) {
        for (const c of options[2] ?? []) {
          const notes = [a, b, c].sort((x, y) => midiOf(x) - midiOf(y));
          const midis = notes.map(midiOf);
          const moves = midis.map((m, v) => Math.abs(m - (previous[v] ?? m)));
          const cost = [
            moves.reduce((sum, m) => sum + m, 0),
            Math.max(...moves),
          ];
          const better =
            (cost[0] ?? 0) < (bestCost[0] ?? 0) ||
            (cost[0] === bestCost[0] && (cost[1] ?? 0) < (bestCost[1] ?? 0));
          if (better) {
            best = notes;
            bestCost = cost;
          }
        }
      }
    }
    result.push(best);
    previous = best.map(midiOf);
  }
  return result;
}

function event(
  note: string,
  time: number,
  duration: number,
  velocity?: number,
): NoteEvent {
  const base = { note, midi: midiOf(note), time, duration };
  return velocity === undefined ? base : { ...base, velocity };
}

/** The chords that set the question's key, in its voicing. */
export function cadenceEvents(
  question: Pick<DegreeQuestion, "tonic" | "voicing" | "scale">,
): NoteEvent[] {
  const { tonic, voicing } = question;
  const scale = question.scale ?? "major";
  const chords = PROGRESSIONS[scale];
  const upper = voiceLead(tonic, chords, voicing);
  let beat = 0;
  return chords.flatMap((chord, index) => {
    const last = index === chords.length - 1;
    const beats = last ? 2 : (chord.beats ?? 1);
    const time = beat * CHORD_SPACING;
    beat += beats;
    const duration = last
      ? LAST_CHORD_DURATION
      : beats * CHORD_SPACING - (CHORD_SPACING - CHORD_DURATION);
    // The bass an octave below: each chord's root, or the tonic throughout.
    const bass = keyNote(tonic, PEDAL.has(scale) ? "1P" : chord.root, -1);
    return [bass, ...(upper[index] ?? [])].map((note) =>
      event(note, time, duration, CHORD_VELOCITY),
    );
  });
}

/** When the note starts after a cadence. */
export const NOTE_START =
  (BEATS - 2) * CHORD_SPACING + LAST_CHORD_DURATION + NOTE_GAP;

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
  scale: DegreeScale = "major",
): Playback {
  return steps(tonic, resolution(place, scale), 0);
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
  scale: DegreeScale = "major",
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
  const path = steps(tonic, resolution(place, scale), QUARTER);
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
  const scale = question.scale ?? "major";
  const chosenPlace = nearestPlace(
    tonic,
    chosen,
    midiOf(question.note),
    question.register,
  );
  const first = steps(tonic, resolution(chosenPlace, scale), 0);
  const end = Math.max(...first.events.map((e) => e.time + e.duration));
  const second = steps(
    tonic,
    resolution(question.place, scale),
    end + COMPARE_GAP,
  );
  return {
    events: [...first.events, ...second.events],
    shown: [...first.shown, ...second.shown],
    chosenSteps: first.shown.length,
  };
}

/**
 * A new degree's introduction in progressive practice (#156's review): the
 * chords, then the new degree between the nearest one already learnt, as a
 * neighbour figure to listen to and sing (mi fa mi, do ti do), each note a
 * quarter note, in the question's octave, lit as it sounds. It isn't a
 * question: nothing is asked.
 */
export function introPlayback(
  question: Pick<DegreeQuestion, "tonic" | "voicing" | "scale" | "register">,
  added: Degree,
  neighbour: Degree,
): Playback {
  const { tonic } = question;
  const place = questionPlace(tonic, added, question.register);
  const next = nearestPlace(
    tonic,
    neighbour,
    midiOf(placeNote(tonic, place)),
    question.register,
  );
  const figure = [next, place, next];
  const events = [...cadenceEvents(question)];
  const shown: Shown[] = [];
  figure.forEach((at, index) => {
    const time = NOTE_START + index * QUARTER;
    const last = index === figure.length - 1;
    const duration = last ? LAST_STEP_DURATION : QUARTER * LEGATO;
    const note = placeNote(tonic, at);
    events.push(event(note, time, duration));
    shown.push({
      midi: midiOf(note),
      degree: at.degree,
      start: time,
      end: time + duration,
    });
  });
  return { events, shown };
}

/** The syllable a lit key shows: "ti". */
export function shownName(shown: Pick<Shown, "degree">): string {
  return DEGREE_INFO[shown.degree].syllable;
}
