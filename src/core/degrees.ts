import { Interval, Note, Scale as TonalScale } from "tonal";
import {
  REPEAT_WEIGHT,
  SCALES,
  SCALE_INFO,
  TONICS,
  pickOther,
  type Scale,
  type Tonic,
} from "./intervals";

/**
 * Scale degrees, for functional ear training (#153, #155): chords set a
 * key, then one note plays, and you name where it sits in the key. 1 is
 * the key's home note, the tonic.
 */

/**
 * Every degree a scale group can ask, low to high. The plain ones are
 * numbers, as in a major key; the others are named for how they differ
 * from it: "b3" is the lowered 3rd, "#4" the raised 4th. ♯4 and ♭5 are the
 * same piano key, named as the group's scale spells it (fi in Lydian, se
 * in Blues and Chromatic).
 */
export const ALL_DEGREES = [
  1,
  "b2",
  2,
  "b3",
  3,
  4,
  "#4",
  "b5",
  5,
  "b6",
  6,
  "b7",
  7,
] as const;

export type Degree = (typeof ALL_DEGREES)[number];

/** The degrees of a major key, the plain ones. */
export const DEGREES = [
  1, 2, 3, 4, 5, 6, 7,
] as const satisfies readonly Degree[];

/**
 * Each degree's movable-do syllable (do is always the tonic, whatever the
 * key or scale), its interval above the tonic, which Tonal spells for the
 * key, and how its number is written.
 */
export const DEGREE_INFO: Record<
  Degree,
  { syllable: string; interval: string; number: string }
> = {
  1: { syllable: "do", interval: "1P", number: "1" },
  b2: { syllable: "ra", interval: "2m", number: "♭2" },
  2: { syllable: "re", interval: "2M", number: "2" },
  b3: { syllable: "me", interval: "3m", number: "♭3" },
  3: { syllable: "mi", interval: "3M", number: "3" },
  4: { syllable: "fa", interval: "4P", number: "4" },
  "#4": { syllable: "fi", interval: "4A", number: "♯4" },
  b5: { syllable: "se", interval: "5d", number: "♭5" },
  5: { syllable: "so", interval: "5P", number: "5" },
  b6: { syllable: "le", interval: "6m", number: "♭6" },
  6: { syllable: "la", interval: "6M", number: "6" },
  b7: { syllable: "te", interval: "7m", number: "♭7" },
  7: { syllable: "ti", interval: "7M", number: "7" },
};

/** A degree's name on its answer: "7 ti", "♭3 me". */
export function degreeLabel(degree: Degree): string {
  return `${DEGREE_INFO[degree].number} ${DEGREE_INFO[degree].syllable}`;
}

/** How many semitones a degree is above the tonic: 0 to 11. */
export function semitones(degree: Degree): number {
  return Interval.semitones(DEGREE_INFO[degree].interval) ?? 0;
}

/**
 * The degree number on its own, without ♭ or ♯: what a number key gives,
 * and how a degree is matched across scale groups (♭3 for 3).
 */
export function degreeNumber(degree: Degree): number {
  return typeof degree === "number" ? degree : Number(degree.slice(1));
}

// --- Scale groups ------------------------------------------------------

/**
 * The scale groups the exercise can ask, as the interval exercise has
 * them, except Locrian: its tonic chord is diminished, and no short chord
 * pattern makes it sound like home, which every question depends on.
 */
export type DegreeScale = Exclude<Scale, "locrian">;

export const DEGREE_SCALES = SCALES.filter(
  (scale): scale is DegreeScale => scale !== "locrian",
);

/** The degree whose interval Tonal names `name` ("3m" is ♭3). */
function degreeOfInterval(name: string): Degree {
  const degree = ALL_DEGREES.find((d) => DEGREE_INFO[d].interval === name);
  if (degree === undefined) throw new RangeError(`no degree for ${name}`);
  return degree;
}

/**
 * Each group's degrees, from Tonal's list of the scale's intervals: Minor
 * is natural minor (1 2 ♭3 4 5 ♭6 ♭7), Chromatic all 12, Blues six.
 */
export const SCALE_DEGREES: Record<DegreeScale, readonly Degree[]> =
  Object.fromEntries(
    DEGREE_SCALES.map((scale): [DegreeScale, readonly Degree[]] => [
      scale,
      scaleIntervals(scale).map(degreeOfInterval),
    ]),
  ) as Record<DegreeScale, readonly Degree[]>;

function scaleIntervals(scale: DegreeScale): string[] {
  const { intervals } = TonalScale.get(SCALE_INFO[scale].tonal);
  if (!intervals.length) throw new RangeError(`unknown scale: ${scale}`);
  return intervals;
}

/** A group's name, as on the interval page: "Harmonic minor". */
export function scaleLabel(scale: DegreeScale): string {
  return SCALE_INFO[scale].label;
}

/**
 * Whether a group's 3rd is minor: its key is then named and spelled as a
 * minor key, and its chords are minor. Chromatic has both 3rds and counts
 * as major, as its chords are.
 */
export function isMinorScale(scale: DegreeScale): boolean {
  const degrees = SCALE_DEGREES[scale];
  return degrees.includes("b3") && !degrees.includes(3);
}

/**
 * The note that sets a group apart from Major or Minor, switched on when
 * the group is chosen, so it's heard from the start (#155's review): with
 * only do, me and so on, Dorian would sound just like Minor.
 */
export const OWN_DEGREES: Partial<Record<DegreeScale, readonly Degree[]>> = {
  dorian: [6],
  phrygian: ["b2"],
  lydian: ["#4"],
  mixolydian: ["b7"],
  "harmonic-minor": [7],
  "melodic-minor": [6, 7],
  blues: ["b5"],
};

/** The tonic chord's notes in a group: 1, 3 or ♭3, and 5. */
export function tonicChord(scale: DegreeScale): Degree[] {
  return [1, isMinorScale(scale) ? "b3" : 3, 5];
}

/**
 * The degrees to ask after switching from one group to another (#155):
 * each degree that was on stays on if the new group has the same note
 * (Blues' ♭5 is Chromatic's ♭5, Lydian's ♯4 is Chromatic's ♭5), or else
 * the degree with the same number (3 mi becomes ♭3 me in Minor). Then the
 * new group's own note is added. With fewer than two, the tonic chord
 * joins them.
 */
export function switchDegrees(
  degrees: readonly Degree[],
  to: DegreeScale,
): Degree[] {
  const available = SCALE_DEGREES[to];
  const kept = new Set<Degree>();
  for (const degree of degrees) {
    const samePitch = available.find((d) => semitones(d) === semitones(degree));
    const sameNumber = available.filter(
      (d) => degreeNumber(d) === degreeNumber(degree),
    );
    const match =
      samePitch ?? (sameNumber.length === 1 ? sameNumber[0] : undefined);
    if (match !== undefined) kept.add(match);
  }
  for (const degree of OWN_DEGREES[to] ?? []) kept.add(degree);
  if (kept.size < MIN_DEGREES) {
    // Too few left: the tonic chord, keeping the group's own note, which
    // the switch is meant to bring in (Codex's review of #157).
    for (const degree of tonicChord(to)) kept.add(degree);
  }
  return available.filter((d) => kept.has(d));
}

// --- Keys --------------------------------------------------------------

/**
 * What a first session asks: the tonic chord's notes, do, mi and so. They
 * are the most stable notes of the key and clearly different from each
 * other, so they're the gentlest start. The others are switched on in the
 * settings.
 */
export const STARTING_DEGREES: readonly Degree[] = [1, 3, 5];

/** At least two degrees are asked, or there would be nothing to tell apart. */
export const MIN_DEGREES = 2;

/** The major-key spelling of a tonic's piano key: "Db" for "C#". */
export function majorSpelling(tonic: string): Tonic {
  const chroma = Note.chroma(tonic);
  const found = TONICS.find((t) => Note.chroma(t) === chroma);
  if (found === undefined) throw new RangeError(`not a tonic: ${tonic}`);
  return found;
}

/** The notes of a group's scale from a tonic, as pitch classes. */
function scaleNotes(tonic: string, scale: DegreeScale): string[] {
  return SCALE_DEGREES[scale].map((d) =>
    Note.transpose(tonic, DEGREE_INFO[d].interval),
  );
}

/** How many sharps and flats a scale's notes have; doubles count apart. */
function accidentals(notes: readonly string[]): {
  doubles: number;
  all: number;
} {
  const acc = notes.map((n) => Note.get(n).acc);
  return {
    doubles: acc.filter((a) => a.length > 1).length,
    all: acc.reduce((sum, a) => sum + a.length, 0),
  };
}

/**
 * A tonic spelled for a group (#155's review): of the two names a piano
 * key can have (D♭ or C♯), the one whose scale needs the fewest double
 * sharps or flats, then the fewest accidentals, then the major-key name.
 * So C♯ minor rather than D♭ minor (B𝄫), A♭ harmonic minor rather than G♯
 * (F𝄪), and every major key as before. Only Chromatic can't always avoid a
 * double accidental, in E♭ and G♯.
 */
export function keyTonic(tonic: string, scale: DegreeScale): string {
  const major = majorSpelling(tonic);
  const other = Note.enharmonic(major);
  const names = [major, other].filter(
    (name, index, all) =>
      /^[A-G][#b]?$/.test(name) &&
      !["Cb", "Fb", "E#", "B#"].includes(name) &&
      all.indexOf(name) === index,
  );
  const score = (name: string) => {
    const { doubles, all } = accidentals(scaleNotes(name, scale));
    return [doubles, all, name === major ? 0 : 1];
  };
  return names.reduce((best, name) => {
    const [a, b] = [score(name), score(best)];
    for (let i = 0; i < a.length; i++) {
      if ((a[i] ?? 0) !== (b[i] ?? 0)) {
        return (a[i] ?? 0) < (b[i] ?? 0) ? name : best;
      }
    }
    return best;
  });
}

/** "A dorian", "C♯ minor": a key's name, as the page shows it. */
export function keyName(tonic: string, scale: DegreeScale): string {
  return `${displayNote(tonic)} ${scaleLabel(scale).toLowerCase()}`;
}

/** "E♭" rather than "Eb", and 𝄪 and 𝄫 for doubles, for reading. */
export function displayNote(name: string): string {
  return (
    name.charAt(0) +
    name
      .slice(1)
      .replace(/##/g, "𝄪")
      .replace(/bb/g, "𝄫")
      .replace(/#/g, "♯")
      .replace(/b/g, "♭")
  );
}

/**
 * Which octave a note is in, against the tonic: -1 the octave below it, 0
 * from the tonic up to its 7th. A path to do can also end on the do of the
 * octave above: 1. In the low and high octaves (`Register`), a note is an
 * octave further down or up: -2 to 2.
 */
export type Octave = -2 | -1 | 0 | 1 | 2;

/**
 * The octave-wide window the note asked sounds in (#156): the middle one,
 * G3 to F♯4, as always, or an octave below or above it. Whichever it is,
 * every degree can be any of its 12 notes across keys, so how high a note
 * sounds still says nothing about its degree. The chords stay in the
 * middle.
 */
export const REGISTERS = ["low", "middle", "high"] as const;

export type Register = (typeof REGISTERS)[number];

/** How many octaves a register moves the note from the middle one. */
export const REGISTER_SHIFT: Record<Register, -1 | 0 | 1> = {
  low: -1,
  middle: 0,
  high: 1,
};

/** A place moved by whole octaves. */
function shifted(place: Place, octaves: number): Place {
  return { ...place, octave: (place.octave + octaves) as Octave };
}

/** One note of the key: a degree in one octave. */
export interface Place {
  degree: Degree;
  octave: Octave;
}

/**
 * Every note of a major key's two octaves around the tonic: each degree
 * in the octave below it and the octave from it up. A question asks one
 * of them, in the question octave (`questionPlace`); a degree chosen to
 * compare plays wherever it's nearest.
 */
export const PLACES: readonly Place[] = ([-1, 0] as const).flatMap((octave) =>
  DEGREES.map((degree) => ({ degree, octave })),
);

/**
 * The tonic's own note: from G3 up to F♯4, so the octave below it and the
 * one above stay within the piano's samples. By the piano key, so C♯ and
 * D♭ are both in octave 4.
 */
export function tonicNote(tonic: string): string {
  const chroma = Note.chroma(tonic);
  if (chroma === undefined) throw new RangeError(`not a tonic: ${tonic}`);
  return `${tonic}${chroma < 7 ? 4 : 3}`;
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
export function keyNote(tonic: string, interval: string, octave = 0): string {
  const note = Note.transpose(tonicNote(tonic), interval);
  if (!note) throw new RangeError(`can't spell ${interval} in ${tonic}`);
  return byOctaves(note, octave);
}

/** The note a degree has in an octave of the key. */
export function placeNote(tonic: string, place: Place): string {
  return keyNote(tonic, DEGREE_INFO[place.degree].interval, place.octave);
}

/** A note's MIDI number (middle C is 60). */
export function midiOf(note: string): number {
  const midi = Note.midi(note);
  if (midi === null) throw new RangeError(`not a note: ${note}`);
  return midi;
}

/** The chords' three voicings, by the first chord's top note: so, do or mi. */
export const VOICINGS = [0, 1, 2] as const;

export type Voicing = (typeof VOICINGS)[number];

/** One question: the key, the note asked, and how the chords are voiced. */
export interface DegreeQuestion {
  /** The tonic, spelled for the group: "C#" in C♯ minor. */
  tonic: string;
  place: Place;
  /** The note, spelled for the key, e.g. "E#5". */
  note: string;
  voicing: Voicing;
  /** The scale group asked; Major if not given. */
  scale?: DegreeScale;
  /** The octave the note sounds in; the middle one if not given. */
  register?: Register;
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

/**
 * Where a degree falls in the question octave, in a key: the middle one,
 * or an octave below or above it in the low and high registers.
 */
export function questionPlace(
  tonic: string,
  degree: Degree,
  register: Register = "middle",
): Place {
  const above: Place = { degree, octave: 0 };
  const middle =
    midiOf(placeNote(tonic, above)) > midiOf(QUESTION_HIGH)
      ? { degree, octave: -1 as const }
      : above;
  return shifted(middle, REGISTER_SHIFT[register]);
}

/**
 * A question in the key: one of `degrees`, where it falls in the question
 * octave (`register`). The chords' voicing is picked at random, so their
 * top note isn't always the same distance from the note. Each degree's
 * chance is its `weight` (1 each by default; weighting.ts in progressive
 * practice). The degree asked just before (`previous`) isn't asked again
 * straight away, unless it needs practice (weighs more than 1), as for
 * intervals: then at REPEAT_WEIGHT of its weight. With only two to pick
 * from, a repeat is as likely as a change, so the answer can't be worked
 * out from the last one.
 */
export function degreeQuestion(
  tonic: string,
  degrees: readonly Degree[],
  random: () => number = Math.random,
  previous?: Degree,
  scale: DegreeScale = "major",
  register: Register = "middle",
  weight: (degree: Degree) => number = () => 1,
): DegreeQuestion {
  if (degrees.length === 0) throw new RangeError("no degrees to ask");
  const again = (degree: Degree) => {
    if (degree !== previous || degrees.length <= MIN_DEGREES) return 1;
    return weight(degree) > 1 ? REPEAT_WEIGHT : 0;
  };
  // Each degree takes a share of the draw as big as its weight. With equal
  // weights, a draw picks the same degree as an even split would.
  const weights = degrees.map((d) => Math.max(0, weight(d)) * again(d));
  let left = draw(random) * weights.reduce((sum, w) => sum + w, 0);
  let degree = degrees[degrees.length - 1];
  for (const [i, d] of degrees.entries()) {
    left -= weights[i] ?? 0;
    if (left < 0) {
      degree = d;
      break;
    }
  }
  if (degree === undefined) throw new RangeError("nothing to pick");
  const place = questionPlace(tonic, degree, register);
  return {
    tonic,
    place,
    note: placeNote(tonic, place),
    voicing: pick(VOICINGS, random),
    scale,
    register,
  };
}

/** A new key at random, never the current one, by its major-key name. */
export function otherTonic(
  current: Tonic | undefined,
  random: () => number = Math.random,
): Tonic {
  return pickOther<Tonic | undefined>(TONICS, current, random) ?? "C";
}

/**
 * The path from a note to the nearest do, one step of the group's scale
 * at a time, for the learner to listen back to and sing: notes up to fa
 * step down to do (fa mi re do); from so up, they step up to the do above
 * (so la ti do), as most functional ear-training methods do. The tritone,
 * halfway, goes the way it's spelled: an altered note leans in the
 * direction it was altered, so ♯4 fi steps up through so and ♭5 se down
 * through fa (#155). So
 * is as near one do as the other; going up through ti, the leading note,
 * is the stronger pull. The steps are the group's own notes (le te do in
 * Minor, se so te do in Blues); Chromatic, where every note is a step,
 * goes on through the major scale's. It's a pattern to sing, not a claim
 * about how each note must resolve: that depends on the music around it.
 * A do is already home: its path is itself. Returns the places in order,
 * starting with the note.
 */
export function resolution(
  place: Place,
  scale: DegreeScale = "major",
): Place[] {
  const { degree, octave } = place;
  if (degree === 1) return [place];
  const own = semitones(degree);
  const steps = SCALE_DEGREES[scale === "chromatic" ? "major" : scale];
  // ♯4 and ♭5 are as far from one do as the other: they go the way
  // they're spelled, as altered notes lean (fi up to so, se down to fa).
  const down = own < semitones("b5") || degree === "b5";
  if (down) {
    const below = steps.filter((d) => semitones(d) < own).reverse();
    return [place, ...below.map((d) => ({ degree: d, octave }))];
  }
  const above = steps.filter((d) => semitones(d) > own);
  return [
    place,
    ...above.map((d) => ({ degree: d, octave })),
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
  tonic: string,
  degree: Degree,
  midi: number,
  register: Register = "middle",
): Place {
  const { low, high } = keyRange(tonic, register);
  const shift = REGISTER_SHIFT[register];
  const places = ([-1, 0, 1] as const)
    .map((octave) => shifted({ degree, octave }, shift))
    .filter((p) => {
      const note = midiOf(placeNote(tonic, p));
      return note >= low && note <= high;
    });
  const distance = (p: Place) => Math.abs(midiOf(placeNote(tonic, p)) - midi);
  return places.reduce((best, p) => (distance(p) < distance(best) ? p : best));
}

/**
 * The lowest and highest notes a question in the key can use, its path to
 * do included, as MIDI: the do an octave below the tonic to the do above,
 * or an octave lower or higher in the low and high registers. The same in
 * every group, as every path ends on a do.
 */
export function keyRange(
  tonic: string,
  register: Register = "middle",
): { low: number; high: number } {
  const midis = PLACES.flatMap((p) =>
    resolution(p).map((step) => midiOf(placeNote(tonic, step))),
  );
  const shift = 12 * REGISTER_SHIFT[register];
  return { low: Math.min(...midis) + shift, high: Math.max(...midis) + shift };
}

// --- Stats -------------------------------------------------------------

/**
 * The stats keep one row per piano key above the tonic, whatever group
 * asked it (#155), as the interval exercise keeps one per interval: ♯4 and
 * ♭5 share theirs.
 */
export const STAT_DEGREES = ALL_DEGREES.filter((d) => d !== "#4");

export type StatDegree = Exclude<Degree, "#4">;

/** The stats row a degree's answers count in. */
export function statDegree(degree: Degree): StatDegree {
  return degree === "#4" ? "b5" : degree;
}

/** A stats row's name: "♭3 me", and "♯4/♭5 fi/se" for the tritone. */
export function statLabel(degree: StatDegree): string {
  return degree === "b5" ? "♯4/♭5 fi/se" : degreeLabel(degree);
}
