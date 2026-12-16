import { describe, expect, it } from "vitest";
import { Note } from "tonal";
import { keyEvent, majorScaleOf, spellKey } from "./keys";
import { NOTE_DURATION, melodicEvents } from "./schedule";
import { TONICS, intervalQuestion } from "./intervals";
import { DEGREE_SCALES, keyScale } from "./degrees";

describe("keyEvent (#31)", () => {
  it("plays one note at once, as long as a question's first note", () => {
    expect(keyEvent("Eb4")).toEqual({
      note: "Eb4",
      midi: 63,
      time: 0,
      duration: NOTE_DURATION,
    });
  });

  it("strikes it as a question's single notes are struck", () => {
    const [first] = melodicEvents(
      intervalQuestion("C4", "3M", "ascending", true),
    );
    expect(keyEvent("C4").velocity).toBe(first?.velocity);
    expect(keyEvent("C4").duration).toBe(first?.duration);
  });

  it("refuses what isn't a note", () => {
    expect(() => keyEvent("H4")).toThrow(RangeError);
  });
});

describe("spellKey (#31)", () => {
  it("spells a note of the key as the key does", () => {
    expect(spellKey(66, majorScaleOf("D4"))).toBe("F#4");
    expect(spellKey(70, majorScaleOf("F4"))).toBe("Bb4");
    // E♯ in F♯ major, and C♭ in G♭ major, in the octave of their pitch.
    expect(spellKey(65, majorScaleOf("F#3"))).toBe("E#4");
    expect(spellKey(59, majorScaleOf("Gb4"))).toBe("Cb4");
    expect(spellKey(72, majorScaleOf("C#4"))).toBe("B#4");
  });

  it("spells other notes on the key's side, flats when it has none", () => {
    expect(spellKey(68, majorScaleOf("D4"))).toBe("G#4");
    expect(spellKey(66, majorScaleOf("C4"))).toBe("Gb4");
    expect(spellKey(66, majorScaleOf("Bb3"))).toBe("Gb4");
  });

  it("takes the plainer of two spellings, and never a double", () => {
    // Chromatic in A♭, spelled from G♯, has F𝄪 for G; in E♭, B𝄫 for A.
    const fromGSharp = keyScale("Ab", "chromatic");
    expect(fromGSharp).toContain("F##");
    expect(spellKey(55, fromGSharp)).toBe("G3");
    const fromEFlat = keyScale("Eb", "chromatic");
    expect(fromEFlat).toContain("Bbb");
    expect(spellKey(57, fromEFlat)).toBe("A3");
    // Only a double in the scale: the key's side instead.
    expect(spellKey(67, ["C#", "F##"])).toBe("G4");
  });

  it("never names a key with a double, in any key Scale degrees has", () => {
    for (const scale of DEGREE_SCALES) {
      for (const tonic of TONICS) {
        const notes = keyScale(tonic, scale);
        for (let midi = 36; midi <= 96; midi++) {
          const name = spellKey(midi, notes);
          expect(
            Note.accidentals(name).length,
            `${name} in ${tonic} ${scale}`,
          ).toBeLessThan(2);
          expect(Note.midi(name), `${name} in ${tonic} ${scale}`).toBe(midi);
        }
      }
    }
  });

  it("always names the key's own pitch", () => {
    for (const root of ["C", "Db", "D", "Eb", "E", "F", "F#", "Gb", "B"]) {
      const scale = majorScaleOf(root);
      for (let midi = 36; midi <= 96; midi++) {
        expect(Note.midi(spellKey(midi, scale)), `${midi} in ${root}`).toBe(
          midi,
        );
      }
    }
  });
});

describe("keyScale (#31)", () => {
  it("spells Scale degrees' keys as the page names them", () => {
    expect(keyScale("Db", "major")).toEqual([
      "Db",
      "Eb",
      "F",
      "Gb",
      "Ab",
      "Bb",
      "C",
    ]);
    expect(keyScale("Db", "minor")[0]).toBe("C#");
    expect(spellKey(64, keyScale("Db", "minor"))).toBe("E4");
    expect(spellKey(61, keyScale("Db", "minor"))).toBe("C#4");
  });
});
