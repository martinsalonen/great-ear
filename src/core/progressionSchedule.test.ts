import { describe, expect, it } from "vitest";
import { midiOf } from "./degrees";
import { TONICS } from "./intervals";
import { chordsAt } from "./progressionProgress";
import {
  CHORD_SPACING,
  LAST_CHORD_DURATION,
  PHRASE_GAP,
  comparisonPlayback,
  endOf,
  numeralPlayback,
  phrasesPlayback,
  questionPlayback,
  questionVoicing,
  slotPlayback,
} from "./progressionSchedule";
import {
  LENGTHS,
  NUMERALS,
  progressionQuestion,
  type ProgressionQuestion,
} from "./progressions";

function seeded(seed = 164): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 2 ** 32;
    return s / 2 ** 32;
  };
}

const C: ProgressionQuestion = {
  tonic: "C",
  chords: ["I", "IV", "ii", "V"],
  voicing: 0,
};

/** Each chord's notes as names, low to high, by the chord's place. */
function chordsOf(
  events: { note: string; time: number }[],
): Record<number, string[]> {
  const out: Record<number, string[]> = {};
  for (const { note, time } of events) {
    (out[Math.round(time / CHORD_SPACING)] ??= []).push(note);
  }
  for (const notes of Object.values(out)) {
    notes.sort((a, b) => midiOf(a) - midiOf(b));
  }
  return out;
}

describe("playing a progression", () => {
  it("plays the chords evenly apart, bass first, the last ringing on", () => {
    const { events, chords } = questionPlayback(C);
    expect(chords.map((c) => [c.start, c.numeral, c.slot])).toEqual([
      [0, "I", 0],
      [CHORD_SPACING, "IV", 1],
      [2 * CHORD_SPACING, "ii", 2],
      [3 * CHORD_SPACING, "V", 3],
    ]);
    expect(chordsOf(events)).toEqual({
      0: ["C3", "C4", "E4", "G4"],
      1: ["F3", "C4", "F4", "A4"],
      2: ["D3", "D4", "F4", "A4"],
      3: ["G2", "D4", "G4", "B4"],
    });
    expect(endOf(questionPlayback(C))).toBeCloseTo(
      3 * CHORD_SPACING + LAST_CHORD_DURATION,
    );
  });

  it("strikes a repeated chord again", () => {
    const { events } = questionPlayback({ ...C, chords: ["I", "V", "V"] });
    const g = events.filter((e) => e.note === "G2");
    expect(g.map((e) => e.time)).toEqual([CHORD_SPACING, 2 * CHORD_SPACING]);
    // Short of the next, so the second is heard as struck again.
    expect((g[0]?.time ?? 0) + (g[0]?.duration ?? 0)).toBeLessThan(
      2 * CHORD_SPACING,
    );
  });

  it("voices vii° with its 3rd doubled, in two octaves", () => {
    const voiced = questionVoicing({ ...C, chords: ["I", "vii", "I"] });
    expect(voiced[1]?.bass).toBe("B2");
    const upper = voiced[1]?.upper ?? [];
    expect(upper.filter((n) => n.startsWith("D"))).toHaveLength(2);
    expect(upper.some((n) => n.startsWith("F"))).toBe(true);
    expect(upper.some((n) => n.startsWith("B"))).toBe(false);
  });

  it("spells the notes for the key", () => {
    const voiced = questionVoicing({ ...C, tonic: "F#", chords: ["I", "vii"] });
    // F♯'s bass is F♯3 (the tonic's note is F♯4), so vii°'s is just below.
    expect(voiced[1]?.bass).toBe("E#3");
  });

  it("stays within the piano's samples in every key and length", () => {
    const random = seeded();
    const low = midiOf("C2");
    const high = midiOf("C6");
    for (const tonic of TONICS) {
      for (const length of LENGTHS) {
        for (let i = 0; i < 20; i++) {
          const question = progressionQuestion(tonic, NUMERALS, length, random);
          for (const { midi } of questionPlayback(question).events) {
            expect(midi).toBeGreaterThanOrEqual(low);
            expect(midi).toBeLessThanOrEqual(high);
          }
        }
      }
    }
  });
});

describe("after an answer", () => {
  it("plays a right slot as the chord before into it, as heard", () => {
    const heard = chordsOf(questionPlayback(C).events);
    const { events, chords } = slotPlayback(C, 2);
    expect(chords.map((c) => [c.numeral, c.slot])).toEqual([
      ["IV", 1],
      ["ii", 2],
    ]);
    const played = chordsOf(events);
    expect(played[0]).toEqual(heard[1]);
    expect(played[1]).toEqual(heard[2]);
  });

  it("plays the first slot alone", () => {
    expect(slotPlayback(C, 0).chords.map((c) => c.numeral)).toEqual(["I"]);
  });

  it("plays a wrong slot into your chord, then the same chord into the right one", () => {
    const { chords } = slotPlayback(C, 2, "V");
    expect(chords.map((c) => [c.numeral, c.slot, c.label])).toEqual([
      ["IV", 1, "You chose: V"],
      ["V", null, null],
      ["IV", 1, "It was: ii"],
      ["ii", 2, null],
    ]);
    const second = chords[2]?.start ?? 0;
    expect(second).toBeCloseTo(
      CHORD_SPACING + LAST_CHORD_DURATION + PHRASE_GAP,
    );
  });

  it("compares your progression with the one asked", () => {
    const { chords } = comparisonPlayback(C, ["IV", "IV", "V"]);
    expect(chords.map((c) => c.numeral)).toEqual([
      "I",
      "IV",
      "IV",
      "V",
      "I",
      "IV",
      "ii",
      "V",
    ]);
    expect(chords[0]?.label).toBe("Your answer");
    expect(chords[4]?.label).toBe("The progression");
    expect(chords.slice(4).map((c) => c.slot)).toEqual([0, 1, 2, 3]);
  });

  it("plays a numeral as I, then it", () => {
    const { chords } = numeralPlayback(C, "vi");
    expect(chords.map((c) => c.numeral)).toEqual(["I", "vi"]);
  });
});

describe("introducing a chord", () => {
  it("plays the phrases with a pause between, naming each chord", () => {
    const { chords } = phrasesPlayback(C, [
      ["I", "IV", "V"],
      ["I", "ii", "V"],
    ]);
    expect(chords.map((c) => c.label)).toEqual([
      "I",
      "IV",
      "V",
      "I",
      "ii",
      "V",
    ]);
    expect(chords[3]?.start).toBeCloseTo(
      2 * CHORD_SPACING + LAST_CHORD_DURATION + PHRASE_GAP,
    );
  });

  it("works for every step's chords", () => {
    for (let step = 1; step <= 5; step++) {
      expect(chordsAt(step).length).toBeGreaterThan(2);
    }
  });
});
