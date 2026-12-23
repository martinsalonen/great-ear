import { Chord as TonalChord, Interval, Note } from "tonal";
import { VOICINGS, displayNote, keyTonic, type Voicing } from "./degrees";
import type { Tonic } from "./intervals";
import type { Chord } from "./voicing";

/**
 * Chord progressions (#164, #167): a short progression in a major or minor
 * key, starting on its home chord, and you name each chord after it by its
 * Roman numeral. Root position only, so a chord's numeral is the scale
 * degree in the bass.
 */

/** A progression's key: major (#164) or minor (#167). */
export const MODES = ["major", "minor"] as const;

export type Mode = (typeof MODES)[number];

/** Borrowed chords have their own moves, but a major home and key. */
export type ProgressionLevel = Mode | "borrowed";

export function modeOf(level: ProgressionLevel): Mode {
  return level === "borrowed" ? "major" : level;
}

/** A major key's chords, by Roman numeral; "vii" is vii°. */
export const MAJOR_NUMERALS = [
  "I",
  "ii",
  "iii",
  "IV",
  "V",
  "vi",
  "vii",
] as const;

/**
 * A minor key's chords for pop, rock and indie songwriters (#167): natural
 * minor's, with both v and V (is that E or Em?), and without ii°, rare in
 * pop and rock. "III", "VI" and "VII" are ♭III, ♭VI and ♭VII.
 */
export const MINOR_NUMERALS = [
  "i",
  "III",
  "iv",
  "v",
  "V",
  "VI",
  "VII",
] as const;

export type Numeral =
  (typeof MAJOR_NUMERALS)[number] | (typeof MINOR_NUMERALS)[number];

/** Each key's chords, in the answers' order. */
export const MODE_NUMERALS: Record<Mode, readonly Numeral[]> = {
  major: MAJOR_NUMERALS,
  minor: MINOR_NUMERALS,
};

export const LEVEL_NUMERALS: Record<ProgressionLevel, readonly Numeral[]> = {
  ...MODE_NUMERALS,
  borrowed: ["I", "IV", "iv", "V", "vi", "VI", "VII"],
};

/** Each key's home chord, which every progression starts on. */
export const HOME: Record<Mode, Numeral> = { major: "I", minor: "i" };

export type TriadQuality = "major" | "minor" | "diminished";

export const NUMERAL_INFO: Record<
  Numeral,
  {
    /**
     * As shown: upper case major, lower case minor, ° diminished; in minor,
     * ♭ where the root is below the major scale's, as pop/rock writing has
     * it.
     */
    label: string;
    /** For screen readers, which read "v" and "V" alike (#167's review). */
    spoken: string;
    /** The root, as an interval above the tonic. */
    interval: string;
    quality: TriadQuality;
  }
> = {
  I: { label: "I", spoken: "major one", interval: "1P", quality: "major" },
  ii: { label: "ii", spoken: "minor two", interval: "2M", quality: "minor" },
  iii: {
    label: "iii",
    spoken: "minor three",
    interval: "3M",
    quality: "minor",
  },
  IV: { label: "IV", spoken: "major four", interval: "4P", quality: "major" },
  V: { label: "V", spoken: "major five", interval: "5P", quality: "major" },
  vi: { label: "vi", spoken: "minor six", interval: "6M", quality: "minor" },
  vii: {
    label: "vii°",
    spoken: "diminished seven",
    interval: "7M",
    quality: "diminished",
  },
  i: { label: "i", spoken: "minor one", interval: "1P", quality: "minor" },
  III: {
    label: "♭III",
    spoken: "major flat three",
    interval: "3m",
    quality: "major",
  },
  iv: { label: "iv", spoken: "minor four", interval: "4P", quality: "minor" },
  v: { label: "v", spoken: "minor five", interval: "5P", quality: "minor" },
  VI: {
    label: "♭VI",
    spoken: "major flat six",
    interval: "6m",
    quality: "major",
  },
  VII: {
    label: "♭VII",
    spoken: "major flat seven",
    interval: "7m",
    quality: "major",
  },
};

export function numeralLabel(numeral: Numeral): string {
  return NUMERAL_INFO[numeral].label;
}

/** "V, major five": what a screen reader says for a numeral. */
export function numeralName(numeral: Numeral): string {
  return `${NUMERAL_INFO[numeral].label}, ${NUMERAL_INFO[numeral].spoken}`;
}

/**
 * Which chord can follow which, per key. Every chord has at least two, so
 * the next chord is never certain. A chord can also be struck again
 * (`canFollow`).
 */
export const MOVES: Record<
  ProgressionLevel,
  Partial<Record<Numeral, readonly Numeral[]>>
> = {
  // #164: the classical phrase model, tonic → predominant → dominant →
  // tonic, with the common pop moves.
  major: {
    I: ["ii", "iii", "IV", "V", "vi", "vii"],
    // ii → I is a pop move.
    ii: ["V", "vii", "I"],
    iii: ["vi", "IV", "ii"],
    // IV → I is the plagal cadence.
    IV: ["V", "vii", "ii", "I"],
    // V → vi is the deceptive cadence, V → IV a rock move.
    V: ["I", "vi", "IV"],
    vi: ["ii", "IV", "V"],
    // vii° → iii as in a chain of falling fifths.
    vii: ["I", "iii"],
  },
  // #167: built so the common minor pop/rock progressions all happen:
  // i–♭VI–♭VII–i, i–♭VI–♭III–♭VII, i–♭III–♭VI–V, i–♭VII–♭VI–V
  // (Andalusian), i–iv–v and i–iv–V. Every chord that can go to V can go
  // to v (the review), so the bass alone never tells them apart.
  minor: {
    i: ["III", "iv", "v", "V", "VI", "VII"],
    III: ["VI", "VII", "iv"],
    iv: ["i", "v", "V", "VI", "VII"],
    v: ["i", "VI", "iv"],
    // V → ♭VI is the deceptive cadence.
    V: ["i", "VI"],
    VI: ["VII", "III", "iv", "v", "V", "i"],
    VII: ["i", "III", "VI"],
  },
  // Pop and rock in major. Allow the same approaches and resolutions
  // for both colours of IV and both sixths, including ♭VI–♭VII–I.
  borrowed: {
    I: ["IV", "iv", "V", "vi", "VI", "VII"],
    IV: ["I", "iv", "V", "VII"],
    iv: ["I", "IV", "V", "VII"],
    V: ["I", "IV", "iv", "vi", "VI", "VII"],
    vi: ["I", "IV", "iv", "V", "VII"],
    VI: ["I", "IV", "iv", "V", "VII"],
    VII: ["I", "IV", "iv", "V", "vi", "VI"],
  },
};

/** How many chords a progression has, the given home chord included. */
export const LENGTHS = [3, 4, 5, 6] as const;

export type Length = (typeof LENGTHS)[number];

/**
 * Whether `next` can follow the chords so far: the first is always the
 * home chord; then a move from MOVES, or the same chord struck again, but
 * never three times in a row (#164's review: without repeats, a chord
 * could often be worked out from its neighbours).
 */
export function canFollow(
  level: ProgressionLevel,
  before: readonly Numeral[],
  next: Numeral,
): boolean {
  const last = before[before.length - 1];
  if (last === undefined) return next === HOME[modeOf(level)];
  if (next === last) return before[before.length - 2] !== last;
  return MOVES[level][last]?.includes(next) ?? false;
}

/** Every progression of a length from `chosen` that keeps the rules. */
function allProgressions(
  level: ProgressionLevel,
  chosen: readonly Numeral[],
  length: number,
): Numeral[][] {
  const out: Numeral[][] = [];
  const walk = (so: Numeral[]) => {
    if (so.length === length) {
      out.push(so);
      return;
    }
    for (const next of chosen) {
      if (canFollow(level, so, next)) walk([...so, next]);
    }
  };
  if (chosen.includes(HOME[modeOf(level)])) walk([]);
  return out;
}

/** How many different progressions of a length the chords can make. */
export function progressionCount(
  level: ProgressionLevel,
  chosen: readonly Numeral[],
  length: number,
): number {
  return allProgressions(level, chosen, length).length;
}

const asked = new Map<string, Numeral[][]>();

/**
 * The progressions that can be asked: those that keep the rules, less any
 * that pass a spot where only one chord could come next (#167's review),
 * so no answer follows from the ones before it. With I and V only, I–I
 * must go on to V, as a chord can't sound three times: those go. Dropping
 * some can leave others with a single way on, so it repeats until none
 * do. Worked out once per choice.
 */
export function askable(
  level: ProgressionLevel,
  chosen: readonly Numeral[],
  length: number,
): Numeral[][] {
  const key = `${level}|${[...chosen].sort().join(" ")}|${length}`;
  const known = asked.get(key);
  if (known) return known;
  let kept = allProgressions(level, chosen, length);
  for (;;) {
    // For each beginning, the chords that can come next among those kept.
    const nexts = new Map<string, Set<Numeral>>();
    for (const chords of kept) {
      for (let place = 1; place < length; place++) {
        const start = chords.slice(0, place).join(" ");
        const next = chords[place];
        if (next === undefined) continue;
        const set = nexts.get(start) ?? new Set<Numeral>();
        set.add(next);
        nexts.set(start, set);
      }
    }
    const open = kept.filter((chords) => {
      for (let place = 1; place < length; place++) {
        const start = chords.slice(0, place).join(" ");
        if ((nexts.get(start)?.size ?? 0) < 2) return false;
      }
      return true;
    });
    if (open.length === kept.length) break;
    kept = open;
  }
  asked.set(key, kept);
  return kept;
}

/**
 * The chords each place of a progression can have, over every progression
 * that can be asked: place 0 is always the home chord.
 */
export function chordsByPlace(
  level: ProgressionLevel,
  chosen: readonly Numeral[],
  length: number,
): Set<Numeral>[] {
  const places = Array.from({ length }, () => new Set<Numeral>());
  for (const chords of askable(level, chosen, length)) {
    chords.forEach((numeral, index) => places[index]?.add(numeral));
  }
  return places;
}

/** `canMake`'s answers, worked out once per choice, as `askable`'s are. */
const makes = new Map<string, boolean>();

/**
 * Whether the chords can make questions of a length: progressions that can
 * be asked, with at least two chords possible in every place answered, so
 * no answer is known before it's heard (review of #165: I and vi
 * alone at 3 chords made only I–I–vi and I–vi–vi), and none that follows
 * from the chords before it (#167's review).
 */
export function canMake(
  level: ProgressionLevel,
  chosen: readonly Numeral[],
  length: number,
): boolean {
  const key = `${level}|${[...chosen].sort().join(" ")}|${length}`;
  const known = makes.get(key);
  if (known !== undefined) return known;
  const result =
    askable(level, chosen, length).length > 0 &&
    chordsByPlace(level, chosen, length)
      .slice(1)
      .every((place) => place.size >= 2);
  makes.set(key, result);
  return result;
}

/** Calls `random` and checks it returned a number in [0, 1). */
function draw(random: () => number): number {
  const value = random();
  if (!(value >= 0 && value < 1)) {
    throw new RangeError("random() must return a number in [0, 1)");
  }
  return value;
}

/** One of `items`, each as likely as its weight. */
function pickWeighted<T>(
  items: readonly T[],
  weight: (item: T) => number,
  random: () => number,
): T {
  const weights = items.map((item) => Math.max(0, weight(item)));
  const total = weights.reduce((sum, w) => sum + w, 0);
  let at = draw(random) * total;
  for (const [index, item] of items.entries()) {
    at -= weights[index] ?? 0;
    if (at < 0) return item;
  }
  const last = items[items.length - 1];
  if (last === undefined) throw new RangeError("nothing to pick");
  return last;
}

/**
 * A progression from the home chord: each next chord at random among those
 * an askable progression has there, as likely as its weight (the ones you
 * miss more often). It can end on any chord, so the last never answers
 * itself.
 */
export function progressionChords(
  level: ProgressionLevel,
  chosen: readonly Numeral[],
  length: number,
  random: () => number = Math.random,
  weight: (numeral: Numeral) => number = () => 1,
): Numeral[] {
  if (!canMake(level, chosen, length)) {
    throw new RangeError(`can't make ${length} chords from ${chosen.join()}`);
  }
  let options = askable(level, chosen, length);
  const chords: Numeral[] = [HOME[modeOf(level)]];
  while (chords.length < length) {
    const place = chords.length;
    const nexts = new Set(options.map((c) => c[place]));
    // In the answers' order, so a seeded test always picks alike.
    const ordered = chosen.filter((n) => nexts.has(n));
    const next = pickWeighted(ordered, weight, random);
    chords.push(next);
    options = options.filter((c) => c[place] === next);
  }
  return chords;
}

export interface ProgressionQuestion {
  mode: Mode;
  /** The key, by its major-key name; `spelledTonic` spells it for minor. */
  tonic: Tonic;
  /** The chords in order; the first, the home chord, is given. */
  chords: readonly Numeral[];
  /** How the first chord is voiced: so, do or mi on top. */
  voicing: Voicing;
}

export function progressionQuestion(
  level: ProgressionLevel,
  tonic: Tonic,
  chosen: readonly Numeral[],
  length: number,
  random: () => number = Math.random,
  weight?: (numeral: Numeral) => number,
): ProgressionQuestion {
  const chords = progressionChords(level, chosen, length, random, weight);
  const voicing = VOICINGS[Math.floor(draw(random) * VOICINGS.length)] ?? 0;
  return { mode: modeOf(level), tonic, chords, voicing };
}

/**
 * The key's tonic, spelled as the key is: a major key by its usual name,
 * a minor key as the scale-degree page spells it, so C♯ minor rather than
 * D♭ minor (#167).
 */
export function spelledTonic(mode: Mode, tonic: string): string {
  return mode === "minor" ? keyTonic(tonic, "minor") : tonic;
}

/**
 * A chord's root, 3rd and 5th as intervals above the tonic, for voicing
 * (`voicing.ts`). vii° doubles its 3rd rather than its root (#164's
 * review): the root is the leading note, which isn't doubled.
 */
export function keyChord(numeral: Numeral): Chord {
  const { interval, quality } = NUMERAL_INFO[numeral];
  const third = Interval.pitchClass(
    Interval.add(interval, quality === "major" ? "3M" : "3m") ?? "",
  );
  const fifth = Interval.pitchClass(
    Interval.add(interval, quality === "diminished" ? "5d" : "5P") ?? "",
  );
  return {
    root: interval,
    upper:
      quality === "diminished"
        ? [third, fifth, third]
        : [Interval.pitchClass(interval), third, fifth],
  };
}

/** A chord's root in the key, spelled for it: E♯ for vii° in F♯ major. */
function rootOf(mode: Mode, tonic: string, numeral: Numeral): string {
  const root = Note.transpose(
    spelledTonic(mode, tonic),
    NUMERAL_INFO[numeral].interval,
  );
  if (!root) throw new RangeError(`no ${numeral} in ${tonic}`);
  return root;
}

/**
 * A chord's notes in the key, spelled for it, root first, from Tonal: E♯
 * G♯ B for vii° in F♯ major; G♯ B♯ D♯ for V in C♯ minor.
 */
export function triadNotes(
  mode: Mode,
  tonic: string,
  numeral: Numeral,
): string[] {
  return TonalChord.getChord(
    NUMERAL_INFO[numeral].quality,
    rootOf(mode, tonic, numeral),
  ).notes;
}

/** A chord's name for reading: "Am", "B°", "F♯", "G♯m". */
export function chordName(mode: Mode, tonic: string, numeral: Numeral): string {
  const suffix = { major: "", minor: "m", diminished: "°" }[
    NUMERAL_INFO[numeral].quality
  ];
  return displayNote(rootOf(mode, tonic, numeral)) + suffix;
}

/** "C major", "C♯ minor". */
export function keyLabel(mode: Mode, tonic: string): string {
  return `${displayNote(spelledTonic(mode, tonic))} ${mode}`;
}
