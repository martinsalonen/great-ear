import { describe, expect, it } from "vitest";
import {
  GROUP_QUALITIES,
  chordQuestion,
  qualityIntervals,
} from "../core/chords";
import { explain, neighbour, tag, tones, word } from "./chordLabels";

describe("Chord labels relative to the root", () => {
  it.each([
    ["3m", "b3", "Me", "♭3"],
    ["3M", "3", "Mi", "3"],
    ["5d", "b5", "Se", "♭5"],
    ["5A", "#5", "Si", "♯5"],
    ["7d", "bb7", "La", "𝄫7"],
    ["7m", "b7", "Te", "♭7"],
    ["7M", "7", "Ti", "7"],
  ])("spells %s in each label mode", (i, degree, name, number) => {
    expect(tag(i, "both")).toEqual({ name, number, degree });
    expect(word(i, "solfege")).toBe(name);
    expect(word(i, "numbers")).toBe(number);
  });
  it("uses the third as the bass of an inverted minor triad, keeping Do on the root", () => {
    const q = chordQuestion("C", 4, ["M", "m"], "broken", [1], () => 0);
    expect(
      tones(q, "m").map((t) => [t.note, word(t.interval, "both")]),
    ).toEqual([
      ["Eb4", "Me ♭3"],
      ["G4", "So 5"],
      ["C5", "Do 1"],
    ]);
  });
  it("can contrast every available quality with a different one in the same set", () => {
    for (const pool of Object.values(GROUP_QUALITIES))
      for (const quality of pool) {
        const other = neighbour(quality, pool);
        expect(pool).toContain(other);
        expect(other).not.toBe(quality);
        for (const i of qualityIntervals(quality))
          expect(tag(i, "both").name).toBeTruthy();
      }
  });
  it("uses the actual third, fifth or seventh that changed", () => {
    expect(explain("M", "m", "both")).toBe("Mi 3 is a half step above Me ♭3.");
    expect(explain("m", "M", "numbers")).toBe("♭3 is a half step below 3.");
    expect(explain("dim", "m", "solfege")).toBe("Se is a half step below So.");
    expect(explain("maj7", "7", "numbers")).toBe("7 is a half step above ♭7.");
  });
  it("does not describe several different notes as one half step", () => {
    expect(explain("maj7", "dim7", "both")).toBe(
      "3 notes differ from diminished 7th.",
    );
  });
});
