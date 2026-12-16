import { ChordType, Interval } from "tonal";
import {
  DEGREE_INFO,
  SCALE_DEGREES,
  keyNote,
  midiOf,
  placeNote,
  questionPlace,
  resolution,
  type Degree,
  type DegreeQuestion,
  type Place,
  type DegreeScale,
} from "./degrees";
import type { NoteEvent } from "./schedule";
import { voiceLead, type Chord } from "./voicing";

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
    Interval.pitchClass(Interval.add(root, i) ?? ""),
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
 * After an answer, a degree tried on its answer (#179): the degree asked
 * from the note itself, and any other in the same octave of the key as it,
 * from do up to ti, then each one's path to do. So every degree tried
 * starts in one octave, as on the keyboard of a key. A comparison plays
 * the choice the same way (#32).
 */
export function hearPlayback(
  question: Pick<DegreeQuestion, "tonic" | "place" | "scale">,
  degree: Degree,
  scale: DegreeScale = question.scale ?? "major",
): Playback {
  const { place } = question;
  const from =
    degree === place.degree ? place : { degree, octave: place.octave };
  return resolutionPlayback(question.tonic, from, scale);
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
 * After a wrong answer: the path to do of the degree chosen, played just as
 * tapping it after the answer plays it (`hearPlayback`, #32), a pause, then
 * the path of the note asked, so the two can be heard side by side and it
 * ends on the right answer, as the interval exercise's comparison does. No
 * chords: the key is already set, and the paths themselves end on do.
 * `chosenSteps` says how many of the notes shown are the choice's.
 */
export function comparisonPlayback(
  question: DegreeQuestion,
  chosen: Degree,
): Playback & { chosenSteps: number } {
  const { tonic } = question;
  const scale = question.scale ?? "major";
  const first = hearPlayback(question, chosen, scale);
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
 * chords, then the new degree on its own and its path to do, as after a
 * right answer ("la | la — ti do"), in the question's octave, lit as it
 * sounds. It lands on do, and the path is the one to sing later. (A
 * neighbour figure, so la so, came first; Martin found it didn't sound
 * natural, as it never came home.) It isn't a question: nothing is asked.
 */
export function introPlayback(
  question: Pick<DegreeQuestion, "tonic" | "voicing" | "scale" | "register">,
  added: Degree,
): Playback {
  const { tonic } = question;
  const place = questionPlace(tonic, added, question.register);
  const reply = rightAnswerPlayback(tonic, place, true, question.scale);
  return {
    events: [
      ...cadenceEvents(question),
      ...reply.events.map((e) => ({ ...e, time: e.time + NOTE_START })),
    ],
    shown: reply.shown.map((s) => ({
      ...s,
      start: s.start + NOTE_START,
      end: s.end + NOTE_START,
    })),
  };
}

/** The syllable a lit key shows: "ti". */
export function shownName(shown: Pick<Shown, "degree">): string {
  return DEGREE_INFO[shown.degree].syllable;
}

/**
 * Every note an answered question can play, as MIDI (#29): its own path,
 * and every degree of its group tapped or compared on its answer (both
 * play as `hearPlayback` does). The keyboard shows them all, so it never
 * has to move while they play.
 */
export function answeredNotes(question: DegreeQuestion): number[] {
  const scale = question.scale ?? "major";
  const notes = resolutionPlayback(question.tonic, question.place, scale).shown;
  for (const degree of SCALE_DEGREES[scale]) {
    notes.push(...hearPlayback(question, degree, scale).shown);
  }
  return [...new Set(notes.map((note) => note.midi))].sort((a, b) => a - b);
}
