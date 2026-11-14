import { describe, expect, it } from "vitest";
import { TONICS } from "./intervals";
import { STEP_CHORDS, chordsAt } from "./progressionProgress";
import {
  LENGTHS,
  MOVES,
  NUMERALS,
  canFollow,
  canMake,
  chordName,
  chordsByPlace,
  keyChord,
  majorKeyName,
  numeralLabel,
  progressionChords,
  progressionCount,
  progressionQuestion,
  triadNotes,
  type Numeral,
} from "./progressions";

function seeded(seed = 164): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 2 ** 32;
    return s / 2 ** 32;
  };
}

/** Whether a whole progression keeps the rules. */
function keepsRules(chords: readonly Numeral[]): boolean {
  return chords.every((n, i) => canFollow(chords.slice(0, i), n));
}

/** Every progression of a length from the chords, by brute force. */
function all(chosen: readonly Numeral[], length: number): Numeral[][] {
  const out: Numeral[][] = [];
  const go = (so: Numeral[]) => {
    if (so.length === length) {
      out.push(so);
      return;
    }
    for (const next of chosen) if (canFollow(so, next)) go([...so, next]);
  };
  go([]);
  return out;
}

/**
 * The share of answers that could be worked out from the chords around
 * them, by someone sure of every other chord: answers with only one chord
 * that fits there.
 */
function deducible(chosen: readonly Numeral[], length: number): number {
  let certain = 0;
  let slots = 0;
  for (const chords of all(chosen, length)) {
    for (let slot = 1; slot < length; slot++) {
      slots++;
      const fits = chosen.filter((n) =>
        keepsRules([...chords.slice(0, slot), n, ...chords.slice(slot + 1)]),
      );
      if (fits.length < 2) certain++;
    }
  }
  return certain / slots;
}

describe("the chords of a major key", () => {
  it("names each numeral as the page shows it", () => {
    expect(NUMERALS.map(numeralLabel)).toEqual([
      "I",
      "ii",
      "iii",
      "IV",
      "V",
      "vi",
      "vii°",
    ]);
  });

  it("spells each chord for its key, from Tonal", () => {
    expect(NUMERALS.map((n) => chordName("C", n))).toEqual([
      "C",
      "Dm",
      "Em",
      "F",
      "G",
      "Am",
      "B°",
    ]);
    // #164's review: vii° in F♯ major is E♯ G♯ B, not F G♯ B.
    expect(triadNotes("F#", "vii")).toEqual(["E#", "G#", "B"]);
    expect(chordName("F#", "vii")).toBe("E♯°");
    expect(chordName("Eb", "ii")).toBe("Fm");
    expect(majorKeyName("Db")).toBe("D♭ major");
  });

  it("voices each chord with its own notes, vii° with its 3rd doubled", () => {
    for (const numeral of NUMERALS) {
      const chord = keyChord(numeral);
      expect(chord.upper).toHaveLength(3);
    }
    expect(keyChord("I").upper).toEqual(["1P", "3M", "5P"]);
    expect(keyChord("vi").upper).toEqual(["6M", "1P", "3M"]);
    // B–D–F–D in C: the leading note isn't doubled.
    expect(keyChord("vii")).toEqual({ root: "7M", upper: ["2M", "4P", "2M"] });
  });
});

describe("which chord can follow which", () => {
  it("starts on I", () => {
    expect(canFollow([], "I")).toBe(true);
    expect(canFollow([], "V")).toBe(false);
  });

  it("follows the moves, or strikes a chord again, never three times", () => {
    expect(canFollow(["I", "V"], "vi")).toBe(true);
    expect(canFollow(["I", "V"], "ii")).toBe(false);
    expect(canFollow(["I", "V"], "V")).toBe(true);
    expect(canFollow(["I", "V", "V"], "V")).toBe(false);
  });

  it("gives every chord at least two others to go to", () => {
    for (const numeral of NUMERALS) {
      expect(MOVES[numeral].length).toBeGreaterThanOrEqual(2);
    }
  });

  it("gives every chord two to go to within every course step", () => {
    for (let step = 1; step <= STEP_CHORDS.length; step++) {
      const chosen = chordsAt(step);
      for (const numeral of chosen) {
        const next = chosen.filter((n) => canFollow([numeral], n));
        expect(next.length, `${numeral} in step ${step}`).toBeGreaterThan(2);
      }
    }
  });

  it("leaves no answer certain in step 1 at 3 or 4 chords", () => {
    expect(deducible(chordsAt(1), 3)).toBe(0);
    expect(deducible(chordsAt(1), 4)).toBe(0);
  });

  it("leaves few answers certain from their neighbours in any step", () => {
    // #164's review: without repeats, every answer in step 1 at 4 chords
    // could be worked out. With them, at most about 3.5% in any step.
    for (let step = 1; step <= STEP_CHORDS.length; step++) {
      for (const length of [3, 4, 5]) {
        expect(deducible(chordsAt(step), length)).toBeLessThan(0.04);
      }
    }
  });
});

describe("what the chords chosen can make", () => {
  it("counts the progressions", () => {
    // I I IV, I I V; I IV then IV, V or I; I V then V, I or IV.
    expect(progressionCount(["I", "IV", "V"], 3)).toBe(2 + 3 + 3);
    expect(progressionCount(["IV", "V"], 3)).toBe(0);
  });

  it("can't make a question where a place would always have the same chord", () => {
    // Codex's review of #165: I and vi alone make only I–I–vi and I–vi–vi
    // at 3 chords, so the last is always vi.
    expect(progressionCount(["I", "vi"], 3)).toBe(2);
    expect(canMake(["I", "vi"], 3)).toBe(false);
    expect(canMake(["I", "iii"], 3)).toBe(false);
    expect(canMake(["I", "iii", "vi"], 4)).toBe(true);
    expect(canMake(["I", "iii", "vi"], 5)).toBe(false);
    expect(canMake(["I", "V"], 6)).toBe(true);
  });

  it("finds the chords each place can have", () => {
    expect(chordsByPlace(["I", "vi"], 3).map((p) => [...p].sort())).toEqual([
      ["I"],
      ["I", "vi"],
      ["vi"],
    ]);
  });

  it("can make every other choice at every length", () => {
    const others = NUMERALS.filter((n) => n !== "I");
    const failing: string[] = [];
    for (let mask = 1; mask < 2 ** others.length; mask++) {
      const chosen: Numeral[] = [
        "I",
        ...others.filter((_, i) => (mask >> i) & 1),
      ];
      for (const length of LENGTHS) {
        if (!canMake(chosen, length))
          failing.push(`${chosen.join(" ")}:${length}`);
      }
    }
    expect(failing).toEqual([
      "I iii:3",
      "I iii:4",
      "I iii:5",
      "I iii:6",
      "I vi:3",
      "I vi:4",
      "I vi:5",
      "I vi:6",
      "I iii vi:5",
      "I iii vi:6",
    ]);
  });
});

describe("generating a progression", () => {
  it("keeps the rules, the chords chosen and the length", () => {
    const random = seeded();
    for (let i = 0; i < 500; i++) {
      const length = LENGTHS[i % LENGTHS.length] ?? 4;
      const chosen = chordsAt((i % STEP_CHORDS.length) + 1);
      const chords = progressionChords(chosen, length, random);
      expect(chords).toHaveLength(length);
      expect(chords[0]).toBe("I");
      expect(keepsRules(chords)).toBe(true);
      expect(chords.every((n) => chosen.includes(n))).toBe(true);
    }
  });

  it("never runs into a dead end", () => {
    const random = seeded(7);
    for (let i = 0; i < 200; i++) {
      expect(progressionChords(["I", "iii", "vi"], 4, random)).toHaveLength(4);
    }
  });

  it("ends on any chord, not only I or V", () => {
    const random = seeded(3);
    const endings = new Set<Numeral>();
    for (let i = 0; i < 300; i++) {
      const chords = progressionChords(chordsAt(5), 4, random);
      endings.add(chords[chords.length - 1] ?? "I");
    }
    expect([...endings].sort()).toEqual([...NUMERALS].sort());
  });

  it("asks a chord more often when it weighs more", () => {
    const random = seeded(11);
    let plain = 0;
    let weighted = 0;
    for (let i = 0; i < 400; i++) {
      plain += progressionChords(chordsAt(3), 4, random).filter(
        (n) => n === "vi",
      ).length;
      weighted += progressionChords(chordsAt(3), 4, random, (n) =>
        n === "vi" ? 4 : 1,
      ).filter((n) => n === "vi").length;
    }
    expect(weighted).toBeGreaterThan(plain * 1.5);
  });

  it("refuses chords that can't make the length", () => {
    expect(() => progressionChords(["I", "vi"], 4)).toThrow(RangeError);
  });

  it("makes a question in a key with a voicing", () => {
    const question = progressionQuestion("D", chordsAt(1), 3, seeded());
    expect(question.tonic).toBe("D");
    expect(question.chords).toHaveLength(3);
    expect([0, 1, 2]).toContain(question.voicing);
    expect(TONICS).toContain(question.tonic);
  });
});
