import { ChordType, Interval, Note } from "tonal";
import { TONICS, pickOther, type Tonic } from "./intervals";

/**
 * Chord qualities (#161): a chord plays, from a root the app picks, and you
 * name its quality. As on the interval page there's no key, only a root.
 */

/** The qualities asked, by Tonal's chord type symbol. */
export const CHORD_QUALITIES = [
  "M",
  "m",
  "dim",
  "aug",
  "maj7",
  "m7",
  "7",
  "m7b5",
  "dim7",
  "sus2",
  "sus4",
  "6",
  "m6",
  "mMaj7",
  "7#5",
  "maj7#5",
  "oM7",
] as const;

export type ChordQuality = (typeof CHORD_QUALITIES)[number];

/** Each quality's name on its answer, and its symbol after the root. */
export const QUALITY_INFO: Record<
  ChordQuality,
  { label: string; symbol: string }
> = {
  M: { label: "Major", symbol: "" },
  m: { label: "Minor", symbol: "m" },
  dim: { label: "Diminished", symbol: "°" },
  aug: { label: "Augmented", symbol: "+" },
  maj7: { label: "Major 7th", symbol: "maj7" },
  m7: { label: "Minor 7th", symbol: "m7" },
  "7": { label: "Dominant 7th", symbol: "7" },
  m7b5: { label: "Half-diminished 7th", symbol: "ø7" },
  dim7: { label: "Diminished 7th", symbol: "°7" },
  sus2: { label: "Suspended 2nd", symbol: "sus2" },
  sus4: { label: "Suspended 4th", symbol: "sus4" },
  "6": { label: "Major 6th", symbol: "6" },
  m6: { label: "Minor 6th", symbol: "m6" },
  mMaj7: { label: "Minor-major 7th", symbol: "m(maj7)" },
  // Not "augmented 7th": books, and Tonal, give that name to either
  // (#161's review). These say what each is.
  "7#5": { label: "Dominant 7th ♯5", symbol: "7(♯5)" },
  "maj7#5": { label: "Major 7th ♯5", symbol: "maj7(♯5)" },
  oM7: { label: "Diminished-major 7th", symbol: "°(maj7)" },
};

/**
 * Qualities played only in root position: a suspended chord turned over
 * is the other suspended chord from another root (Csus2 played from G is
 * Gsus4), so an inversion would have two right answers. No other pair in a
 * group sounds alike in any inversion; a test checks it.
 */
export const ROOT_POSITION_ONLY: ReadonlySet<ChordQuality> = new Set([
  "sus2",
  "sus4",
]);

/** A quality's intervals above the root, from Tonal: "1P 3M 5P" for major. */
export function qualityIntervals(quality: ChordQuality): string[] {
  const { intervals } = ChordType.get(quality);
  if (!intervals.length) throw new RangeError(`unknown chord: ${quality}`);
  return intervals;
}

/**
 * The groups: Triads and Sevenths as segments on the page, as the interval
 * page has Major and Minor, and two more behind its More menu.
 */
export const CHORD_GROUPS = [
  "triads",
  "sevenths",
  "sus",
  "sixths",
  "more7",
] as const;

export type ChordGroup = (typeof CHORD_GROUPS)[number];

/** Each group's qualities, in the order its answers show them. */
export const GROUP_QUALITIES: Record<ChordGroup, readonly ChordQuality[]> = {
  triads: ["M", "m", "dim", "aug"],
  sevenths: ["maj7", "m7", "7", "m7b5", "dim7"],
  // Apart from the 6ths (#161's review): mixed, three notes against four
  // could be told apart by counting, broken.
  sus: ["sus2", "sus4"],
  sixths: ["6", "m6"],
  more7: ["mMaj7", "7#5", "maj7#5", "oM7"],
};

export const GROUP_LABELS: Record<ChordGroup, string> = {
  triads: "Triads",
  sevenths: "Sevenths",
  sus: "Suspended",
  sixths: "Added 6ths",
  more7: "More 7ths",
};

/** The groups behind More ▾. */
export const MORE_GROUPS: readonly ChordGroup[] = ["sus", "sixths", "more7"];

/** How a chord is played: all at once, or one note after another first. */
export const CHORD_SOUNDS = ["together", "broken"] as const;

export type ChordSound = (typeof CHORD_SOUNDS)[number];

/**
 * The inversions a chord can be played in: 0 is root position, 1 the 3rd
 * in the bass, 2 the 5th, 3 the 7th (four-note chords only). The page lets
 * you choose any of them, at least one.
 */
export const INVERSIONS = [0, 1, 2, 3] as const;

export type Inversion = (typeof INVERSIONS)[number];

/** "Root position", "1st inversion" … */
export const INVERSION_LABELS: Record<Inversion, string> = {
  0: "Root position",
  1: "1st inversion",
  2: "2nd inversion",
  3: "3rd inversion",
};

/**
 * The inversions a group's chords can be played in: three for triads,
 * four for four-note chords, root position only for suspended chords.
 */
export function groupInversions(group: ChordGroup): number[] {
  const qualities = GROUP_QUALITIES[group];
  if (qualities.every((q) => ROOT_POSITION_ONLY.has(q))) return [0];
  const size = Math.max(...qualities.map((q) => qualityIntervals(q).length));
  return INVERSIONS.filter((i) => i < size);
}

/**
 * The chosen inversions a group has; root position if none (#162's
 * review): switching from Sevenths with only the 3rd inversion on to
 * Triads would otherwise show nothing chosen.
 */
export function fitInversions(
  inversions: readonly number[],
  group: ChordGroup,
): number[] {
  const available = groupInversions(group);
  const kept = available.filter((i) => inversions.includes(i));
  return kept.length ? kept : [0];
}

/**
 * The inversion a quality is really played in: triads have no 3rd
 * inversion, and suspended chords none at all.
 */
export function playedInversion(
  quality: ChordQuality,
  inversion: number,
): number {
  if (ROOT_POSITION_ONLY.has(quality)) return 0;
  return Math.min(inversion, qualityIntervals(quality).length - 1);
}

/**
 * The octaves a root can be in: 3, around middle C, or 4. Not 2: chords
 * that low sound muddy on a piano and blur the notes that tell qualities
 * apart.
 */
export const CHORD_OCTAVES = [3, 4] as const;

export type ChordOctave = (typeof CHORD_OCTAVES)[number];

/** The highest note the piano's samples reach well: C6. */
const HIGHEST = Note.midi("C6") ?? 84;

/** A chord's notes, lowest first, spelled from its root (C°7: C E♭ G♭ B𝄫). */
export function chordNotes(
  root: string,
  octave: number,
  quality: ChordQuality,
  inversion: number,
  shift = 0,
): string[] {
  const base = `${root}${octave + shift}`;
  const notes = qualityIntervals(quality).map((interval) => {
    const note = Note.transpose(base, interval);
    if (!note) throw new RangeError(`can't spell ${quality} on ${base}`);
    return note;
  });
  // An inversion moves the lowest notes up an octave: the 3rd, 5th or 7th
  // is then in the bass.
  const turns = Math.min(Math.max(0, inversion), notes.length - 1);
  return [
    ...notes.slice(turns),
    ...notes.slice(0, turns).map((n) => Note.transpose(n, "8P")),
  ];
}

/** A note's MIDI number. */
export function midiOf(note: string): number {
  const midi = Note.midi(note);
  if (midi === null) throw new RangeError(`not a note: ${note}`);
  return midi;
}

/**
 * Where a chord sits: an octave lower than its root's octave, or not. It's
 * chosen before the quality, so that every quality being practised fits
 * under the samples' top at this root and inversion (#161's review): if
 * only some needed moving down, the jump would give the answer away.
 */
export function placement(
  root: string,
  octave: number,
  inversion: number,
  qualities: readonly ChordQuality[],
): 0 | -1 {
  const fits = (shift: number) =>
    qualities.every((quality) =>
      chordNotes(
        root,
        octave,
        quality,
        playedInversion(quality, inversion),
        shift,
      ).every((note) => midiOf(note) <= HIGHEST),
    );
  if (fits(0)) return 0;
  // Checked rather than assumed (#162's review): with octaves 3 and 4 an
  // octave down always fits, which a test covers; a wider range must not
  // play above the samples silently.
  if (fits(-1)) return -1;
  throw new RangeError(`no room for chords on ${root}${octave}`);
}

/** One question: the chord asked, where it sits and how it's played. */
export interface ChordQuestion {
  root: Tonic;
  octave: ChordOctave;
  quality: ChordQuality;
  inversion: number;
  /** An octave down from the root's octave (-1), or not (0). */
  shift: 0 | -1;
  sound: ChordSound;
}

/** The question's notes, or another quality's in the same place. */
export function questionNotes(
  question: ChordQuestion,
  quality: ChordQuality = question.quality,
): string[] {
  return chordNotes(
    question.root,
    question.octave,
    quality,
    playedInversion(quality, question.inversion),
    question.shift,
  );
}

/**
 * Where the keyboard starts after an answer (#23): the lowest note that any
 * of the qualities has in the question's root, inversion and octave. Given
 * the question's whole group, every chord heard until the next question,
 * the one asked, a choice compared and an answer tapped, then fits on it,
 * even one switched off since, and it doesn't move between them.
 */
export function lowestNote(
  question: ChordQuestion,
  qualities: readonly ChordQuality[],
): number {
  return Math.min(
    ...[question.quality, ...qualities].flatMap((quality) =>
      questionNotes(question, quality).map(midiOf),
    ),
  );
}

/** Calls `random` and checks it returned a number in [0, 1). */
function draw(random: () => number): number {
  const value = random();
  if (!(value >= 0 && value < 1)) {
    throw new RangeError("random() must return a number in [0, 1)");
  }
  return value;
}

/**
 * A question in a root and octave: the inversion first (one of those
 * allowed that the chords asked have), then where the chord sits, then the
 * quality, weighted by `weight` (1 each by default). The quality asked just
 * before isn't asked again straight away, unless it needs practice or only
 * two are asked, as on the interval page.
 */
export function chordQuestion(
  root: Tonic,
  octave: ChordOctave,
  qualities: readonly ChordQuality[],
  sound: ChordSound,
  inversions: readonly number[],
  random: () => number = Math.random,
  previous?: ChordQuality,
  weight: (quality: ChordQuality) => number = () => 1,
): ChordQuestion {
  if (qualities.length === 0) throw new RangeError("no chords to ask");
  const size = Math.max(...qualities.map((q) => qualityIntervals(q).length));
  const allowed = inversions.filter((i) => i < size);
  const choices = allowed.length ? allowed : [0];
  const inversion = choices[Math.floor(draw(random) * choices.length)] ?? 0;
  const shift = placement(root, octave, inversion, qualities);
  const again = (quality: ChordQuality) => {
    if (quality !== previous || qualities.length <= 2) return 1;
    return weight(quality) > 1 ? 0.5 : 0;
  };
  const weights = qualities.map((q) => Math.max(0, weight(q)) * again(q));
  let left = draw(random) * weights.reduce((sum, w) => sum + w, 0);
  let quality = qualities[qualities.length - 1];
  for (const [i, q] of qualities.entries()) {
    left -= weights[i] ?? 0;
    if (left < 0) {
      quality = q;
      break;
    }
  }
  if (quality === undefined) throw new RangeError("nothing to pick");
  return { root, octave, quality, inversion, shift, sound };
}

/** A new root at random, never the current one. */
export function otherRoot(
  current: Tonic | undefined,
  random: () => number = Math.random,
): Tonic {
  return pickOther<Tonic | undefined>(TONICS, current, random) ?? "C";
}

/** "E♭" for "Eb", with 𝄪 and 𝄫 for doubles. */
export function displayNote(name: string): string {
  return Note.pitchClass(name)
    .replace(/##/g, "𝄪")
    .replace(/bb/g, "𝄫")
    .replace(/#/g, "♯")
    .replace(/b/g, "♭");
}

/** "E♭4": a note with its octave, as words say which keys are lit (#23). */
export function displayNoteInOctave(name: string): string {
  return `${displayNote(name)}${Note.get(name).oct ?? ""}`;
}

/** "F♯+", "C°7": a chord's symbol from its root. */
export function chordSymbol(root: string, quality: ChordQuality): string {
  return `${displayNote(root)}${QUALITY_INFO[quality].symbol}`;
}

/** The notes as the feedback names them: "F♯ A♯ C𝄪". */
export function notesText(notes: readonly string[]): string {
  return notes.map(displayNote).join(" ");
}

/** The chord member an interval is: "3rd", "5th", "7th". */
function member(interval: string): string {
  const number = Interval.get(interval).num;
  return number === 3 ? "3rd" : number === 5 ? "5th" : `${number}th`;
}

/**
 * What changes from one quality to another, from Tonal's intervals: "the
 * 5th falls a semitone". For the introduction of a new quality after the
 * one it's closest to (#161).
 */
export function differenceText(from: ChordQuality, to: ChordQuality): string {
  const a = qualityIntervals(from);
  const b = qualityIntervals(to);
  const changes: string[] = [];
  b.forEach((interval, i) => {
    const before = a[i];
    if (before === undefined || before === interval) return;
    const by =
      (Interval.semitones(interval) ?? 0) - (Interval.semitones(before) ?? 0);
    const amount =
      Math.abs(by) === 1 ? "a semitone" : `${Math.abs(by)} semitones`;
    changes.push(
      `the ${member(interval)} ${by < 0 ? "falls" : "rises"} ${amount}`,
    );
  });
  return changes.join(" and ");
}
