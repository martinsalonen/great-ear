import { describe, expect, it } from "vitest";
import {
  DIRECTIONS,
  INTERVALS,
  ROOT,
  createQuestion,
  intervalLabel,
  pickDirection,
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
