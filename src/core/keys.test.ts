import { describe, expect, it } from "vitest";
import { Note } from "tonal";
import { keyEvent, majorScaleOf, spellKey } from "./keys";
import { melodicEvents } from "./schedule";
import {
  NOTE_DURATION as DEGREE_NOTE_DURATION,
  questionEvents,
} from "./degreeSchedule";
import { startDegreeQuiz } from "./degreeQuiz";
import { TONICS, intervalQuestion } from "./intervals";
import { DEGREE_SCALES, keyScale } from "./degrees";

describe("keyEvent (#31)", () => {
  it("plays one note at once, as long as a question's note in Intervals", () => {
    const [first] = melodicEvents(
      intervalQuestion("C4", "3M", "ascending", true),
    );
    expect(keyEvent("Eb4")).toEqual({
      note: "Eb4",
      midi: 63,
      time: 0,
      duration: first?.duration,
    });
    expect(keyEvent("C4").velocity).toBe(first?.velocity);
  });

  it("and as long as a question's note in Scale degrees", () => {
    const question = startDegreeQuiz(() => 0).question;
    const [note] = questionEvents(question, false);
    expect(note?.duration).toBe(DEGREE_NOTE_DURATION);
    expect(keyEvent("C4", DEGREE_NOTE_DURATION)).toEqual({
      note: "C4",
      midi: 60,
      time: 0,
      duration: note?.duration,
    });
    expect(keyEvent("C4", DEGREE_NOTE_DURATION).velocity).toBe(note?.velocity);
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

  it("spells other notes on the key's side", () => {
    expect(spellKey(68, majorScaleOf("D4"))).toBe("G#4");
    expect(spellKey(66, majorScaleOf("Bb3"))).toBe("Gb4");
  });

  it("names black keys C♯ E♭ F♯ G♯ B♭ in a key with no sharps or flats", () => {
    const names = (scale: string[]) =>
      [61, 63, 66, 68, 70].map((midi) => spellKey(midi, scale));
    expect(names(majorScaleOf("C4"))).toEqual([
      "C#4",
      "Eb4",
      "F#4",
      "G#4",
      "Bb4",
    ]);
    // A minor: G♯, its leading note.
    expect(names(keyScale("A", "minor"))).toEqual([
      "C#4",
      "Eb4",
      "F#4",
      "G#4",
      "Bb4",
    ]);
    // In the octave of their pitch.
    expect(spellKey(49, majorScaleOf("C4"))).toBe("C#3");
    expect(spellKey(82, majorScaleOf("C4"))).toBe("Bb5");
  });

  it("never names a key with a double, taking the key's side instead", () => {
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
