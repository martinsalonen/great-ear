import { describe, expect, it } from "vitest";
import { intervalNote, readLabelMode } from "./intervalLabels";

describe("Labels relative to the lower pitch", () => {
  it.each([
    [0, "C4", "Do", "1", "1"],
    [1, "Db4", "Ra", "♭2", "b2"],
    [3, "Eb4", "Me", "♭3", "b3"],
    [6, "F#4", "Fi", "♯4", "#4"],
    [6, "Gb4", "Se", "♭5", "b5"],
    [7, "G4", "So", "5", "5"],
    [12, "C5", "Do", "8", "1"],
    [13, "Db5", "Ra", "♭9", "b2"],
    [14, "D5", "Re", "9", "2"],
  ] as const)(
    "names %s semitones from C4 to %s",
    (distance, pitch, name, number, degree) => {
      expect(intervalNote(distance, "both", "C4", pitch)).toEqual({
        degree,
        name,
        number,
      });
      expect(intervalNote(distance, "numbers", "C4", pitch)).toEqual({
        degree,
        name: "",
        number,
      });
      expect(intervalNote(distance, "solfege", "C4", pitch)).toEqual({
        degree,
        name,
        number: "",
      });
    },
  );
  it("defaults to both unless a single label was selected", () => {
    for (const value of [undefined, null, "both", "unknown", 1])
      expect(readLabelMode(value)).toBe("both");
    expect(readLabelMode("numbers")).toBe("numbers");
    expect(readLabelMode("solfege")).toBe("solfege");
  });
});
