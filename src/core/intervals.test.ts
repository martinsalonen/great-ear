import { describe, expect, it } from "vitest";
import { Interval, Note } from "tonal";
import {
  ALL_INTERVALS,
  DEFAULT_KEY,
  DIRECTIONS,
  INTERVALS,
  MINOR_INTERVALS,
  OCTAVES,
  ROOT,
  SCALES,
  SCALE_INTERVALS,
  SIMPLE_INTERVALS,
  TONICS,
  createQuestion,
  intervalLabel,
  intervalQuestion,
  pickDirection,
  pickOther,
  rootNote,
  type IntervalName,
} from "./intervals";

const fixed = (value: number) => () => value;

/**
 * What `pick` gives once with each of `count` numbers spread evenly over
 * [0, 1), each in the middle of its share. Every choice gets as many picks
 * as its share of the odds, however the picker lays its choices out, so
 * tests can check what is picked, and how often, without knowing which
 * number gives which choice (#192). This assumes a pick turns one number
 * into one choice, by cutting [0, 1) into a slice per choice; a picker
 * that drew again on a repeat would loop forever on the fixed number.
 */
function pickEvenly<T>(count: number, pick: (random: () => number) => T): T[] {
  return Array.from({ length: count }, (_, i) =>
    pick(fixed((i + 0.5) / count)),
  );
}

/** Checks that `picked` holds each of `expected` equally often, and nothing else. */
function expectEven<T>(picked: readonly T[], expected: readonly T[]): void {
  const counts = new Map<T, number>();
  for (const item of picked) counts.set(item, (counts.get(item) ?? 0) + 1);
  expect(new Set(counts.keys())).toEqual(new Set(expected));
  expect(new Set(counts.values()).size).toBe(1);
}

const names = (intervals: readonly { name: IntervalName }[]) =>
  intervals.map(({ name }) => name);

describe("INTERVALS", () => {
  it("covers C major from C4 up to the octave, in order", () => {
    expect(INTERVALS.map((interval) => interval.name)).toEqual([
      "2M",
      "3M",
      "4P",
      "5P",
      "6M",
      "7M",
      "8P",
    ]);
  });
});

describe("createQuestion", () => {
  it("always starts on C4", () => {
    expect(ROOT).toBe("C4");
    expect(createQuestion(fixed(0)).root).toBe("C4");
  });

  it.each([
    ["2M", "D4"],
    ["3M", "E4"],
    ["4P", "F4"],
    ["5P", "G4"],
    ["6M", "A4"],
    ["7M", "B4"],
    ["8P", "C5"],
  ])("can ask %s, whose top note is %s", (interval, top) => {
    const asked = pickEvenly(7, (random) => createQuestion(random));
    expect(asked).toContainEqual({
      root: "C4",
      top,
      interval,
      direction: "ascending",
    });
  });

  it("asks each interval equally often", () => {
    expectEven(
      pickEvenly(70, (random) => createQuestion(random).interval),
      names(INTERVALS),
    );
  });

  it("still picks an interval it may ask for values just below 1", () => {
    for (const value of [0.999999, 1 - 2 ** -53]) {
      for (const previous of [undefined, ...names(INTERVALS)]) {
        const { interval } = createQuestion(fixed(value), previous);
        expect(names(INTERVALS)).toContain(interval);
        expect(interval).not.toBe(previous);
      }
    }
  });

  it("never picks the previous interval again", () => {
    // Each of the other six is as likely as before.
    for (const name of names(INTERVALS)) {
      expectEven(
        pickEvenly(60, (random) => createQuestion(random, name).interval),
        names(INTERVALS).filter((other) => other !== name),
      );
    }
  });

  it("picks from the given intervals, and repeats only with two", () => {
    const [, , , M3, , , P5, , , , , P8] = ALL_INTERVALS;
    const three = [M3, P5, P8];
    // 3M was asked last: the other two are left.
    const fromThree = pickEvenly(20, (random) =>
      createQuestion(random, "3M", "ascending", "C4", three),
    );
    expectEven(
      fromThree.map((question) => question.interval),
      ["5P", "8P"],
    );
    expect(fromThree).toContainEqual({
      root: "C4",
      top: "G4",
      interval: "5P",
      direction: "ascending",
    });
    // With two, the last one can come again.
    expectEven(
      pickEvenly(
        20,
        (random) =>
          createQuestion(random, "3M", "ascending", "C4", [M3, P5]).interval,
      ),
      ["3M", "5P"],
    );
  });

  it("rejects random values outside [0, 1)", () => {
    expect(() => createQuestion(fixed(1))).toThrow(RangeError);
    expect(() => createQuestion(fixed(-0.1))).toThrow(RangeError);
    expect(() => createQuestion(fixed(Number.NaN))).toThrow(RangeError);
  });

  it("uses Math.random by default", () => {
    const question = createQuestion();
    expect(INTERVALS.map((interval) => interval.name)).toContain(
      question.interval,
    );
  });
});

describe("createQuestion with a direction", () => {
  it("keeps the same notes and marks the direction", () => {
    const asked = pickEvenly(7, (random) =>
      createQuestion(random, undefined, "descending"),
    );
    expect(asked).toContainEqual({
      root: "C4",
      top: "E4",
      interval: "3M",
      direction: "descending",
    });
    for (const question of asked) {
      expect(question).toEqual({
        ...intervalQuestion("C4", question.interval, "ascending"),
        direction: "descending",
      });
    }
  });

  it("excludes the previous interval in either direction", () => {
    expectEven(
      pickEvenly(
        60,
        (random) => createQuestion(random, "2M", "descending").interval,
      ),
      names(INTERVALS).filter((name) => name !== "2M"),
    );
  });
});

describe("keys", () => {
  it("offers all 12 tonics, one per piano key in the octave", () => {
    expect(TONICS).toHaveLength(12);
    const chromas = TONICS.map((tonic) => Note.chroma(tonic));
    expect(new Set(chromas).size).toBe(12);
    expect(chromas).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  });

  it("starts in C major from middle C", () => {
    expect(DEFAULT_KEY).toEqual({ root: "C", octave: 4 });
    expect(rootNote(DEFAULT_KEY)).toBe("C4");
    expect(ROOT).toBe("C4");
  });

  it("names the root with its octave", () => {
    expect(rootNote({ root: "F#", octave: 2 })).toBe("F#2");
    expect(rootNote({ root: "Bb", octave: 3 })).toBe("Bb3");
  });

  it("stays within C2 to B5, the range the piano samples cover", () => {
    expect(OCTAVES).toEqual([2, 3, 4]);
    const pitches: number[] = [];
    for (const tonic of TONICS) {
      for (const octave of OCTAVES) {
        for (let i = 0; i < INTERVALS.length; i++) {
          const question = createQuestion(
            fixed(i / INTERVALS.length),
            undefined,
            "ascending",
            rootNote({ root: tonic, octave }),
          );
          pitches.push(Note.midi(question.root) ?? NaN);
          pitches.push(Note.midi(question.top) ?? NaN);
        }
      }
    }
    expect(Math.min(...pitches)).toBe(Note.midi("C2"));
    expect(Math.max(...pitches)).toBe(Note.midi("B5"));
  });
});

describe("createQuestion in another key", () => {
  it.each([
    ["G3", "3M", "B3"],
    ["F#4", "7M", "E#5"],
    ["Bb2", "4P", "Eb3"],
    ["Db4", "8P", "Db5"],
  ])("from %s, %s is spelled for the key", (root, interval, top) => {
    const asked = pickEvenly(7, (random) =>
      createQuestion(random, undefined, "ascending", root),
    );
    expect(asked).toContainEqual({
      root,
      top,
      interval,
      direction: "ascending",
    });
  });

  it("keeps the interval in semitones in every key", () => {
    for (const tonic of TONICS) {
      const asked = pickEvenly(7, (random) =>
        createQuestion(
          random,
          undefined,
          "descending",
          rootNote({ root: tonic, octave: 3 }),
        ),
      );
      for (const question of asked) {
        const semitones =
          (Note.midi(question.top) ?? NaN) - (Note.midi(question.root) ?? NaN);
        expect(semitones).toBe(Interval.semitones(question.interval));
      }
    }
  });

  it("rejects a root that isn't a note", () => {
    expect(() =>
      createQuestion(fixed(0), undefined, "ascending", "H4"),
    ).toThrow(RangeError);
  });
});

describe("pickDirection", () => {
  it("returns a single direction as it is, without drawing", () => {
    const never = () => {
      throw new Error("random() shouldn't be called");
    };
    expect(pickDirection("ascending", never)).toBe("ascending");
    expect(pickDirection("descending", never)).toBe("descending");
  });

  it("goes each way half the time with both directions", () => {
    expect(DIRECTIONS).toEqual(["ascending", "descending"]);
    expectEven(
      pickEvenly(100, (random) => pickDirection("both", random)),
      DIRECTIONS,
    );
    // Values at either end of [0, 1) still give a direction.
    for (const value of [0, 0.999999, 1 - 2 ** -53]) {
      expect(DIRECTIONS).toContain(pickDirection("both", fixed(value)));
    }
  });

  it("rejects random values outside [0, 1)", () => {
    expect(() => pickDirection("both", fixed(1))).toThrow(RangeError);
    expect(() => pickDirection("both", fixed(Number.NaN))).toThrow(RangeError);
  });

  it("uses Math.random by default", () => {
    expect(DIRECTIONS).toContain(pickDirection("both"));
  });
});

describe("intervalLabel", () => {
  it("gives the readable name", () => {
    expect(intervalLabel("3M")).toBe("Major 3rd");
    expect(intervalLabel("8P")).toBe("Octave");
  });
});

describe("minor scale", () => {
  it("is natural minor: the major scale with a lower 3rd, 6th and 7th", () => {
    expect(MINOR_INTERVALS.map((interval) => interval.name)).toEqual([
      "2M",
      "3m",
      "4P",
      "5P",
      "6m",
      "7m",
      "8P",
    ]);
    expect(SCALE_INTERVALS.major).toEqual(INTERVALS);
    expect(SCALE_INTERVALS.minor).toEqual(MINOR_INTERVALS);
  });

  it("lists every interval once, from the minor 2nd to the major 9th", () => {
    const semitones = ALL_INTERVALS.map(
      (interval) =>
        (Note.midi(Note.transpose("C4", interval.name)) ?? NaN) - 60,
    );
    expect(semitones).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
    for (const scale of SCALES) {
      for (const interval of SCALE_INTERVALS[scale]) {
        expect(ALL_INTERVALS).toContain(interval);
      }
    }
  });

  it("labels the minor intervals", () => {
    expect(intervalLabel("3m")).toBe("Minor 3rd");
    expect(intervalLabel("6m")).toBe("Minor 6th");
    expect(intervalLabel("7m")).toBe("Minor 7th");
  });

  it.each([
    ["A3", "3m", "C4"],
    ["C#4", "6m", "A4"],
    ["G#2", "7m", "F#3"],
    ["Eb3", "6m", "Cb4"],
  ])("from %s, spells %s as %s for the key", (root, interval, top) => {
    const asked = pickEvenly(7, (random) =>
      createQuestion(random, undefined, "ascending", root, "minor"),
    );
    expect(asked).toContainEqual({
      root,
      top,
      interval,
      direction: "ascending",
    });
  });

  it("never picks the previous interval in minor either", () => {
    expectEven(
      pickEvenly(
        60,
        (random) =>
          createQuestion(random, "2M", "ascending", "A3", "minor").interval,
      ),
      names(MINOR_INTERVALS).filter((name) => name !== "2M"),
    );
  });
});

describe("pickOther", () => {
  it("never picks the current item", () => {
    for (const current of OCTAVES) {
      for (let i = 0; i < 4; i++) {
        expect(pickOther(OCTAVES, current, fixed(i / 4))).not.toBe(current);
      }
    }
  });

  it("can pick every other item, each as often", () => {
    expectEven(
      pickEvenly(110, (random) => pickOther(TONICS, "C", random)),
      TONICS.filter((tonic) => tonic !== "C"),
    );
  });

  it("rejects random values outside [0, 1), and a list with nothing else", () => {
    expect(() => pickOther(OCTAVES, 2, fixed(1))).toThrow(RangeError);
    expect(() => pickOther([4], 4, fixed(0))).toThrow(RangeError);
  });
});

describe("intervalQuestion", () => {
  it("builds the question for the given interval", () => {
    expect(intervalQuestion("C4", "4P", "ascending")).toEqual({
      root: "C4",
      top: "F4",
      interval: "4P",
      direction: "ascending",
    });
  });

  it("keeps the root and direction, for comparing with the one asked", () => {
    const asked = createQuestion(fixed(0.5), undefined, "descending", "Bb2");
    for (const { name } of ALL_INTERVALS) {
      const other = intervalQuestion(asked.root, name, asked.direction);
      expect(other.root).toBe("Bb2");
      expect(other.direction).toBe("descending");
      expect(other.interval).toBe(name);
    }
  });

  it("spells the top note for the key", () => {
    expect(intervalQuestion("F#3", "7M", "ascending").top).toBe("E#4");
    expect(intervalQuestion("Db4", "3m", "ascending").top).toBe("Fb4");
  });

  it("gives the same notes as createQuestion for the same interval", () => {
    const asked = createQuestion(fixed(0.3), undefined, "ascending", "G3");
    expect(intervalQuestion("G3", asked.interval, "ascending")).toEqual(asked);
  });

  it("rejects a root that isn't a note", () => {
    expect(() => intervalQuestion("H4", "5P", "ascending")).toThrow(RangeError);
  });
});

describe("scale groups", () => {
  it("are named after their scale, with chromatic as all 12", () => {
    expect(SCALES).toHaveLength(13);
    expect(SCALE_INTERVALS.chromatic).toHaveLength(12);
    expect(SCALE_INTERVALS.chromatic).toEqual(SIMPLE_INTERVALS);
  });

  it.each([
    ["dorian", ["2M", "3m", "4P", "5P", "6M", "7m", "8P"]],
    ["phrygian", ["2m", "3m", "4P", "5P", "6m", "7m", "8P"]],
    ["lydian", ["2M", "3M", "4A", "5P", "6M", "7M", "8P"]],
    ["mixolydian", ["2M", "3M", "4P", "5P", "6M", "7m", "8P"]],
    ["locrian", ["2m", "3m", "4P", "4A", "6m", "7m", "8P"]],
    ["harmonic-minor", ["2M", "3m", "4P", "5P", "6m", "7M", "8P"]],
    ["melodic-minor", ["2M", "3m", "4P", "5P", "6M", "7M", "8P"]],
    ["major-pentatonic", ["2M", "3M", "5P", "6M", "8P"]],
    ["minor-pentatonic", ["3m", "4P", "5P", "7m", "8P"]],
    ["blues", ["3m", "4P", "4A", "5P", "7m", "8P"]],
  ] as const)("%s asks %j", (scale, names) => {
    expect(SCALE_INTERVALS[scale].map((interval) => interval.name)).toEqual(
      names,
    );
  });

  it("only ever asks the quiz's own 12 intervals, smallest first", () => {
    for (const scale of SCALES) {
      const asked = SCALE_INTERVALS[scale];
      expect(asked.at(-1)?.name, scale).toBe("8P");
      for (const interval of asked) expect(ALL_INTERVALS).toContain(interval);
      const order = asked.map((i) => ALL_INTERVALS.indexOf(i));
      expect(order, scale).toEqual([...order].sort((a, b) => a - b));
    }
  });

  it("names the minor 2nd and the tritone", () => {
    expect(intervalLabel("2m")).toBe("Minor 2nd");
    expect(intervalLabel("4A")).toBe("Tritone");
  });

  it("picks from the group it's given", () => {
    expectEven(
      pickEvenly(
        60,
        (random) =>
          createQuestion(random, undefined, "ascending", "C4", "blues")
            .interval,
      ),
      names(SCALE_INTERVALS.blues),
    );
    const chromatic = pickEvenly(120, (random) =>
      createQuestion(random, undefined, "ascending", "C4", "chromatic"),
    );
    expectEven(
      chromatic.map((question) => question.interval),
      names(SIMPLE_INTERVALS),
    );
    expect(chromatic).toContainEqual(
      expect.objectContaining({ interval: "2m", top: "Db4" }),
    );
    expect(chromatic).toContainEqual(
      expect.objectContaining({ interval: "4A", top: "F#4" }),
    );
  });
});

describe("plain spelling, with no key", () => {
  it("replaces hard-to-read names with the simpler one", () => {
    const top = (root: string, interval: "2m" | "3m" | "4A" | "7M") =>
      intervalQuestion(root, interval, "ascending", true).top;
    // Strictly, these would be E𝄫, E♯, B♯, F♭, E♯ and C♭.
    expect(top("Db4", "2m")).toBe("D4");
    expect(top("B3", "4A")).toBe("F4");
    expect(top("F#3", "4A")).toBe("C4");
    expect(top("Db4", "3m")).toBe("E4");
    expect(top("F#3", "7M")).toBe("F4");
    expect(top("Bb3", "2m")).toBe("B3");
    // Readable names stay as the interval spells them.
    expect(top("C4", "4A")).toBe("F#4");
    expect(top("E4", "4A")).toBe("A#4");
  });

  it("is off unless asked for, so a key's strict spelling is still there", () => {
    expect(intervalQuestion("F#3", "7M", "ascending").top).toBe("E#4");
    const strict = pickEvenly(7, (random) =>
      createQuestion(random, undefined, "ascending", "F#3"),
    );
    expect(strict).toContainEqual(
      expect.objectContaining({ interval: "7M", top: "E#4" }),
    );
    const plain = pickEvenly(7, (random) =>
      createQuestion(random, undefined, "ascending", "F#3", "major", true),
    );
    expect(plain).toContainEqual(
      expect.objectContaining({ interval: "7M", top: "F4" }),
    );
  });

  it("gives every root and group readable names, within the samples' range", () => {
    for (const root of TONICS) {
      for (const octave of OCTAVES) {
        for (const scale of SCALES) {
          for (const { name } of SCALE_INTERVALS[scale]) {
            const from = rootNote({ root, octave });
            const { top } = intervalQuestion(from, name, "ascending", true);
            const { acc, pc } = Note.get(top);
            expect(acc.length, `${from} + ${name} = ${top}`).toBeLessThan(2);
            expect(["E#", "B#", "Fb", "Cb"]).not.toContain(pc);
            // C2 to B5: the samples cover them (samples/piano/README.md).
            const midi = Note.midi(top) ?? NaN;
            expect(midi).toBeGreaterThanOrEqual(36);
            expect(midi).toBeLessThanOrEqual(83);
          }
        }
      }
    }
  });
});

describe("createQuestion with weights", () => {
  const two = SCALE_INTERVALS.chromatic.filter(
    ({ name }) => name === "4P" || name === "5P",
  );

  it("picks as an even split would, with equal weights", () => {
    for (const value of [0, 0.1, 0.3, 0.5, 0.7, 0.99]) {
      const even = createQuestion(fixed(value), "3M", "ascending");
      const weighted = createQuestion(
        fixed(value),
        "3M",
        "ascending",
        undefined,
        "major",
        false,
        () => 1,
      );
      expect(weighted).toEqual(even);
    }
  });

  it("gives each interval a share of the draw as big as its weight", () => {
    // The 4th weighs 3 and the 5th 1: the 4th gets three picks in four.
    const weight = (name: string) => (name === "4P" ? 3 : 1);
    const picked = pickEvenly(
      400,
      (random) =>
        createQuestion(
          random,
          undefined,
          "ascending",
          undefined,
          two,
          false,
          weight,
        ).interval,
    );
    expect(picked.filter((name) => name === "4P")).toHaveLength(300);
    expect(picked.filter((name) => name === "5P")).toHaveLength(100);
  });

  it("never picks an interval weighing nothing", () => {
    for (const value of [0, 0.5, 0.99]) {
      expect(
        createQuestion(
          fixed(value),
          undefined,
          "ascending",
          undefined,
          two,
          false,
          (name) => (name === "5P" ? 1 : 0),
        ).interval,
      ).toBe("5P");
    }
  });
});
