import { describe, expect, it } from "vitest";
import { Note } from "tonal";
import {
  ALL_INTERVALS,
  DEFAULT_KEY,
  DIRECTIONS,
  INTERVALS,
  MINOR_INTERVALS,
  MINOR_TONICS,
  OCTAVES,
  ROOT,
  SCALES,
  SCALE_INTERVALS,
  SCALE_TONICS,
  TONICS,
  createQuestion,
  intervalLabel,
  intervalQuestion,
  pickDirection,
  pickOther,
  rootNote,
  spellTonic,
} from "./intervals";

const fixed = (value: number) => () => value;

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
    [0 / 7, "2M", "D4"],
    [1 / 7, "3M", "E4"],
    [2 / 7, "4P", "F4"],
    [3 / 7, "5P", "G4"],
    [4 / 7, "6M", "A4"],
    [5 / 7, "7M", "B4"],
    [6 / 7, "8P", "C5"],
  ])("random() = %f picks %s, whose top note is %s", (value, interval, top) => {
    expect(createQuestion(fixed(value))).toEqual({
      root: "C4",
      top,
      interval,
      direction: "ascending",
    });
  });

  it("picks the last interval for values just below 1", () => {
    expect(createQuestion(fixed(0.999999)).interval).toBe("8P");
  });

  it("never picks the previous interval again", () => {
    // With 2M excluded, the six choices start at 3M.
    expect(createQuestion(fixed(0), "2M").interval).toBe("3M");
    // With 8P excluded, the last choice is 7M.
    expect(createQuestion(fixed(0.999999), "8P").interval).toBe("7M");
    for (const { name } of INTERVALS) {
      for (let i = 0; i < 6; i++) {
        expect(createQuestion(fixed(i / 6), name).interval).not.toBe(name);
      }
    }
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
    expect(createQuestion(fixed(1 / 7), undefined, "descending")).toEqual({
      root: "C4",
      top: "E4",
      interval: "3M",
      direction: "descending",
    });
  });

  it("excludes the previous interval in either direction", () => {
    expect(createQuestion(fixed(0), "2M", "descending").interval).toBe("3M");
  });
});

describe("keys", () => {
  it("offers all 12 tonics, one per piano key in the octave", () => {
    expect(TONICS).toHaveLength(12);
    const chromas = TONICS.map((tonic) => Note.chroma(tonic));
    expect(new Set(chromas).size).toBe(12);
  });

  it("starts in C major from middle C", () => {
    expect(DEFAULT_KEY).toEqual({ tonic: "C", octave: 4 });
    expect(rootNote(DEFAULT_KEY)).toBe("C4");
    expect(ROOT).toBe("C4");
  });

  it("names the root with its octave", () => {
    expect(rootNote({ tonic: "F#", octave: 2 })).toBe("F#2");
    expect(rootNote({ tonic: "Bb", octave: 3 })).toBe("Bb3");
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
            rootNote({ tonic, octave }),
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
    ["G3", "3M", 1 / 7, "B3"],
    ["F#4", "7M", 5 / 7, "E#5"],
    ["Bb2", "4P", 2 / 7, "Eb3"],
    ["Db4", "8P", 6 / 7, "Db5"],
  ])("from %s, %s is spelled for the key", (root, interval, value, top) => {
    expect(createQuestion(fixed(value), undefined, "ascending", root)).toEqual({
      root,
      top,
      interval,
      direction: "ascending",
    });
  });

  it("keeps the interval in semitones in every key", () => {
    for (const tonic of TONICS) {
      const question = createQuestion(
        fixed(1 / 7), // 3M
        undefined,
        "descending",
        rootNote({ tonic, octave: 3 }),
      );
      const semitones =
        (Note.midi(question.top) ?? NaN) - (Note.midi(question.root) ?? NaN);
      expect(semitones).toBe(4);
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

  it("splits both directions at one half", () => {
    expect(DIRECTIONS).toEqual(["ascending", "descending"]);
    expect(pickDirection("both", fixed(0))).toBe("ascending");
    expect(pickDirection("both", fixed(0.499999))).toBe("ascending");
    expect(pickDirection("both", fixed(0.5))).toBe("descending");
    expect(pickDirection("both", fixed(0.999999))).toBe("descending");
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
    expect(SCALE_INTERVALS).toEqual({
      major: INTERVALS,
      minor: MINOR_INTERVALS,
    });
  });

  it("lists every interval once, from the smallest to the octave", () => {
    const semitones = ALL_INTERVALS.map(
      (interval) =>
        (Note.midi(Note.transpose("C4", interval.name)) ?? NaN) - 60,
    );
    expect(semitones).toEqual([2, 3, 4, 5, 7, 8, 9, 10, 11, 12]);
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
    ["A3", 1 / 7, "3m", "C4"],
    ["C#4", 4 / 7, "6m", "A4"],
    ["G#2", 5 / 7, "7m", "F#3"],
    ["Eb3", 4 / 7, "6m", "Cb4"],
  ])(
    "from %s, picks %s and spells %s for the key",
    (root, value, interval, top) => {
      expect(
        createQuestion(fixed(value), undefined, "ascending", root, "minor"),
      ).toEqual({ root, top, interval, direction: "ascending" });
    },
  );

  it("never picks the previous interval in minor either", () => {
    expect(
      createQuestion(fixed(0), "2M", "ascending", "A3", "minor").interval,
    ).toBe("3m");
  });
});

describe("minor tonics", () => {
  it("are the same 12 piano keys, spelled for minor", () => {
    expect(MINOR_TONICS).toHaveLength(12);
    expect(MINOR_TONICS.map((tonic) => Note.chroma(tonic))).toEqual(
      TONICS.map((tonic) => Note.chroma(tonic)),
    );
    expect(MINOR_TONICS).toContain("C#");
    expect(MINOR_TONICS).toContain("G#");
    expect(SCALE_TONICS).toEqual({ major: TONICS, minor: MINOR_TONICS });
  });

  it("need no double flats or sharps in any minor key", () => {
    for (const tonic of MINOR_TONICS) {
      for (const interval of MINOR_INTERVALS) {
        expect(Note.transpose(`${tonic}4`, interval.name)).not.toMatch(/bb|##/);
      }
    }
  });

  it("stay within C2 to B5 in every octave", () => {
    const pitches = MINOR_TONICS.flatMap((tonic) =>
      OCTAVES.flatMap((octave) =>
        MINOR_INTERVALS.map(
          (interval) =>
            Note.midi(Note.transpose(`${tonic}${octave}`, interval.name)) ??
            NaN,
        ),
      ),
    );
    expect(Math.max(...pitches)).toBeLessThanOrEqual(Note.midi("B5") ?? NaN);
    expect(Math.min(...pitches)).toBeGreaterThanOrEqual(Note.midi("C2") ?? NaN);
  });
});

describe("spellTonic", () => {
  it("respells only the tonics that differ between major and minor", () => {
    expect(spellTonic("Db", "minor")).toBe("C#");
    expect(spellTonic("Ab", "minor")).toBe("G#");
    expect(spellTonic("C#", "major")).toBe("Db");
    expect(spellTonic("G#", "major")).toBe("Ab");
    expect(spellTonic("Eb", "minor")).toBe("Eb");
    expect(spellTonic("F#", "major")).toBe("F#");
  });

  it("keeps every tonic on its piano key", () => {
    for (const scale of SCALES) {
      for (const tonic of [...TONICS, ...MINOR_TONICS]) {
        const spelled = spellTonic(tonic, scale);
        expect(Note.chroma(spelled)).toBe(Note.chroma(tonic));
        expect(SCALE_TONICS[scale]).toContain(spelled);
      }
    }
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

  it("can pick every other item", () => {
    const picked = new Set(
      [0, 1 / 11, 5 / 11, 10 / 11].map((value) =>
        pickOther(TONICS, "C", fixed(value)),
      ),
    );
    expect(picked).toEqual(new Set(["Db", "D", "F#", "B"]));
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
