import { DEGREES, degreeLabel } from "./degrees";

/** Melodies (#83) keeps both dos in the same phrase, one octave apart. */
export const MELODY_DEGREES = [...DEGREES, 8] as const;
export type MelodyDegree = (typeof MELODY_DEGREES)[number];
export type Tune = readonly MelodyDegree[];
type Leap = readonly [MelodyDegree, MelodyDegree];

export function melodyLabel(degree: MelodyDegree): string {
  return degree === 8 ? "8 upper do" : degreeLabel(degree);
}

export interface MelodyStep {
  degrees: Tune;
  starts: Tune;
  /** Show the opening note and leave it out of scoring. */
  given?: boolean;
  /** Extra moves beyond steps, repeats and thirds, in either direction. */
  leaps: readonly Leap[];
  length: number;
  target: MelodyDegree | Leap | null;
  boost: number;
  examples: readonly [Tune, Tune];
}

const triad = [1, 3, 5] as const;
const fifth = [[1, 5]] as const;
const tonicLeaps = [...fifth, [5, 8], [3, 8], [1, 8]] as const;

export const MELODY_STEPS: readonly MelodyStep[] = [
  {
    degrees: [1, 2, 3],
    starts: [1],
    given: true,
    leaps: [],
    length: 4,
    target: null,
    boost: 1,
    examples: [
      [1, 2, 3, 2],
      [1, 2, 2, 1],
    ],
  },
  {
    degrees: [1, 2, 3],
    starts: [1, 3],
    leaps: [],
    length: 4,
    target: [1, 3],
    boost: 1.25,
    examples: [
      [1, 3, 1, 2],
      [3, 1, 2, 3],
    ],
  },
  {
    degrees: [1, 2, 3, 4],
    starts: [1, 3],
    leaps: [],
    length: 4,
    target: 4,
    boost: 1.5,
    examples: [
      [3, 4, 3],
      [1, 2, 3, 4, 3],
    ],
  },
  {
    degrees: [1, 2, 3, 4, 5],
    starts: triad,
    leaps: [],
    length: 5,
    target: 5,
    boost: 1,
    examples: [
      [3, 4, 5, 4],
      [5, 4, 3, 2],
    ],
  },
  {
    degrees: [1, 2, 3, 4, 5],
    starts: triad,
    leaps: fifth,
    length: 5,
    target: [1, 5],
    boost: 5,
    examples: [
      [1, 3, 5, 3, 1],
      [1, 5, 4, 3, 2],
    ],
  },
  {
    degrees: [1, 2, 3, 4, 5, 8],
    starts: triad,
    leaps: tonicLeaps,
    length: 5,
    target: 8,
    boost: 3,
    examples: [
      [3, 5, 8, 5],
      [1, 8, 1],
    ],
  },
  {
    degrees: [1, 2, 3, 4, 5, 6, 8],
    starts: triad,
    leaps: tonicLeaps,
    length: 5,
    target: 6,
    boost: 2.5,
    examples: [
      [5, 6, 5],
      [3, 5, 6, 5],
    ],
  },
  {
    degrees: MELODY_DEGREES,
    starts: triad,
    leaps: tonicLeaps,
    length: 6,
    target: 7,
    boost: 4,
    examples: [
      [5, 7, 8],
      [5, 6, 7, 8],
    ],
  },
  {
    degrees: MELODY_DEGREES,
    starts: MELODY_DEGREES,
    leaps: [...tonicLeaps, [1, 4], [4, 8], [2, 5]],
    length: 8,
    target: null,
    boost: 1,
    examples: [
      [1, 4, 8, 7, 6, 5, 4],
      [2, 5, 4, 3, 2, 1, 1],
    ],
  },
];

export function melodyStep(step: number): MelodyStep {
  const rules = MELODY_STEPS[step - 1];
  if (!rules) throw new RangeError("unknown melody step");
  return rules;
}

function matches(
  [a, b]: Leap,
  from: MelodyDegree | undefined,
  to: MelodyDegree,
) {
  return (from === a && to === b) || (from === b && to === a);
}

export function hitsTarget(
  target: MelodyStep["target"],
  from: MelodyDegree | undefined,
  to: MelodyDegree,
): boolean {
  if (target === null) return false;
  return typeof target === "number" ? to === target : matches(target, from, to);
}

/** Which notes can follow this beginning. Missing degrees keep their places:
 * before la and ti appear, 5 to 8 is already a fourth. */
export function melodyChoices(step: MelodyStep, before: Tune): Tune {
  const last = before.at(-1);
  if (last === undefined) return step.starts;
  return step.degrees.filter((d) => {
    if (d === last) return before.at(-2) !== last;
    return (
      Math.abs(d - last) <= 2 ||
      step.leaps.some((pair) => matches(pair, last, d))
    );
  });
}

/** Session only. A right answer clears that degree's previous mistake. */
export interface MelodyHistory {
  missed: ReadonlySet<MelodyDegree>;
  recent: readonly Tune[];
}

export interface MelodyChoice {
  degree: MelodyDegree;
  probability: number;
}

/** One draw per note. The cap comes last, including when a recent tune
 * has just two possible endings. Rejecting that tune would give one away. */
export function melodyProbabilities(
  step: MelodyStep,
  length: number,
  before: Tune,
  history: MelodyHistory,
): MelodyChoice[] {
  const last = before.at(-1);
  const previous = before.at(-2);
  const final = before.length === length - 1;
  const targetHeard = before.some((d, i) =>
    hitsTarget(step.target, before[i - 1], d),
  );
  const choices = melodyChoices(step, before);
  const weighted = choices.map((degree) => {
    let weight = 1;
    if (last !== undefined) {
      const distance = Math.abs(degree - last);
      weight = distance === 1 ? 4 : distance <= 2 ? 2 : 1;
      if (
        previous !== undefined &&
        Math.abs(last - previous) > 2 &&
        degree === last - Math.sign(last - previous)
      ) {
        weight *= 1.5;
      }
    }
    if (final && [1, 3, 5, 8].includes(degree)) weight *= 1.25;
    if (!targetHeard && hitsTarget(step.target, last, degree)) {
      weight *= step.boost;
    }
    if (history.missed.has(degree)) weight *= 1.5;
    if (
      final &&
      history.recent.some(
        (tune) =>
          tune.length === length &&
          tune.at(-1) === degree &&
          before.every((d, i) => d === tune[i]),
      )
    ) {
      weight *= 0.1;
    }
    return { degree, weight };
  });
  const total = weighted.reduce((sum, c) => sum + c.weight, 0);
  const capped =
    weighted.length > 1
      ? weighted.find((c) => c.weight > 0.7 * total)
      : undefined;
  return weighted.map((c) => ({
    degree: c.degree,
    probability: !capped
      ? c.weight / total
      : c === capped
        ? 0.7
        : (0.3 * c.weight) / (total - capped.weight),
  }));
}

export function generateMelody(
  step: MelodyStep,
  length: number,
  history: MelodyHistory,
  random: () => number = Math.random,
): Tune {
  const tune: MelodyDegree[] = [];
  while (tune.length < length) {
    const choices = melodyProbabilities(step, length, tune, history);
    let left = random();
    if (!(left >= 0 && left < 1)) {
      throw new RangeError("random() must return a number in [0, 1)");
    }
    // Let the last note take any rounding remainder.
    const picked =
      choices.find((choice) => {
        left -= choice.probability;
        return left < 0;
      }) ?? choices.at(-1);
    if (!picked) throw new RangeError("no possible next note");
    tune.push(picked.degree);
  }
  return tune;
}
