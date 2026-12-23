import { describe, expect, it } from "vitest";
import { VOICINGS, midiOf } from "./degrees";
import { TONICS } from "./intervals";
import { chordsAt, introductionAt } from "./progressionProgress";
import {
  BASS_VELOCITY,
  CHORD_SPACING,
  CHORD_VELOCITY,
  HELD,
  LAST_CHORD_DURATION,
  PHRASE_GAP,
  SPEEDS,
  SPEED_SPACING,
  answerPlayback,
  comparePlayback,
  endOf,
  numeralPlayback,
  phrasesPlayback,
  questionPlayback,
  questionVoicing,
  slotPlayback,
} from "./progressionSchedule";
import {
  LENGTHS,
  MODES,
  MODE_NUMERALS,
  progressionQuestion,
  chordName,
  keyLabel,
  triadNotes,
  type ProgressionQuestion,
} from "./progressions";

/** For tests that go through every key and length: CI's runners are shared
 * and can be ten times slower than a laptop, past the 5 s default (#184). */
const EXHAUSTIVE_TIMEOUT = 20_000;

function seeded(seed = 164): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 2 ** 32;
    return s / 2 ** 32;
  };
}

const C: ProgressionQuestion = {
  mode: "major",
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

  // Thousands of notes: collected and checked once, as one expect() per
  // note is slow, with a longer limit for a busy CI runner (#184).
  it(
    "stays within the piano's samples in every key and length",
    { timeout: EXHAUSTIVE_TIMEOUT },
    () => {
      const random = seeded();
      const low = midiOf("C2");
      const high = midiOf("C6");
      const outside: string[] = [];
      for (const mode of MODES) {
        for (const tonic of TONICS) {
          for (const length of LENGTHS) {
            for (let i = 0; i < 20; i++) {
              const question = progressionQuestion(
                mode,
                tonic,
                MODE_NUMERALS[mode],
                length,
                random,
              );
              for (const { midi } of questionPlayback(question).events) {
                if (!(midi >= low && midi <= high)) {
                  outside.push(
                    `${question.chords.join(" ")} in ${tonic} ${mode}: ${midi}`,
                  );
                }
              }
            }
          }
        }
      }
      expect(outside).toEqual([]);
    },
  );
});

describe("a clearer bass and a slower start (#170)", () => {
  it("strikes the bass harder than the notes above it, in every playback", () => {
    const playbacks = [
      questionPlayback(C),
      questionPlayback(C, undefined, "slow"),
      answerPlayback(C, ["IV", "IV", "V"]),
      slotPlayback(C, 2),
      numeralPlayback(C, "vi"),
      phrasesPlayback(C, [["I", "IV", "V"]]),
    ];
    expect(BASS_VELOCITY).toBeGreaterThan(CHORD_VELOCITY);
    for (const { events, chords } of playbacks) {
      for (const chord of chords) {
        const notes = events
          .filter((e) => e.time === chord.start)
          .sort((a, b) => a.midi - b.midi);
        expect(notes).toHaveLength(4);
        // The lowest note is the bass.
        expect(notes[0]?.velocity).toBe(BASS_VELOCITY);
        for (const upper of notes.slice(1)) {
          expect(upper.velocity).toBe(CHORD_VELOCITY);
        }
      }
    }
  });

  it("spaces the chords by the speed, each held a little short of the next", () => {
    expect(SPEED_SPACING.slow).toBeGreaterThan(SPEED_SPACING.medium);
    expect(SPEED_SPACING.medium).toBeGreaterThan(SPEED_SPACING.fast);
    for (const speed of SPEEDS) {
      const spacing = SPEED_SPACING[speed];
      const { events, chords } = questionPlayback(C, undefined, speed);
      expect(chords.map((c) => c.start)).toEqual([
        0,
        spacing,
        2 * spacing,
        3 * spacing,
      ]);
      const first = events.find((e) => e.time === 0);
      expect(first?.duration).toBeCloseTo(spacing * HELD);
      // The last chord rings on, longer than the ones before at any speed.
      expect(LAST_CHORD_DURATION).toBeGreaterThan(spacing * HELD);
      expect(endOf(questionPlayback(C, undefined, speed))).toBeCloseTo(
        3 * spacing + LAST_CHORD_DURATION,
      );
    }
    // Without a speed: fast, as before #170.
    expect(questionPlayback(C).chords[1]?.start).toBe(SPEED_SPACING.fast);
  });

  it("plays your answer and introductions at the speed given", () => {
    expect(answerPlayback(C, ["IV", "IV", "V"], "slow").chords[1]?.start).toBe(
      SPEED_SPACING.slow,
    );
    expect(
      phrasesPlayback(C, [["I", "IV", "V"]], "slow").chords[1]?.start,
    ).toBe(SPEED_SPACING.slow);
  });
});

describe("minor keys", () => {
  const Am: ProgressionQuestion = {
    mode: "minor",
    tonic: "A",
    chords: ["i", "iv", "V", "VI"],
    voicing: 0,
  };

  it("plays the chords of the minor key, ♭VI and ♭VII below home", () => {
    const voiced = questionVoicing({
      ...Am,
      chords: ["i", "VI", "VII", "i"],
    });
    expect(voiced.map((v) => v.bass)).toEqual(["A2", "F2", "G2", "A2"]);
    expect(voiced[1]?.upper.map((n) => n.replace(/\d/, "")).sort()).toEqual([
      "A",
      "C",
      "F",
    ]);
  });

  it("spells a minor key as a minor key: G♯ in C♯ minor's V, B♯ its 3rd", () => {
    const voiced = questionVoicing({ ...Am, tonic: "Db", chords: ["i", "V"] });
    expect(voiced[0]?.bass.replace(/\d/, "")).toBe("C#");
    expect(voiced[1]?.upper.map((n) => n.replace(/\d/, "")).sort()).toEqual([
      "B#",
      "D#",
      "G#",
    ]);
  });

  it("plays a numeral alone, in the question's register", () => {
    const { chords, events } = numeralPlayback(Am, "VII");
    expect(chords.map((c) => [c.numeral, c.label])).toEqual([["VII", "♭VII"]]);
    expect(events.map((e) => e.note.replace(/\d/, "")).sort()).toEqual([
      "B",
      "D",
      "G",
      "G",
    ]);
  });
});

describe("after an answer (#168: one chord at a time)", () => {
  it("plays a slot's chord alone, as it sounded in the question", () => {
    const heard = chordsOf(questionPlayback(C).events);
    const { events, chords } = slotPlayback(C, 2);
    expect(chords.map((c) => [c.numeral, c.slot, c.start])).toEqual([
      ["ii", 2, 0],
    ]);
    expect(chordsOf(events)[0]).toEqual(heard[2]);
  });

  it("plays the first slot alone", () => {
    expect(slotPlayback(C, 0).chords.map((c) => c.numeral)).toEqual(["I"]);
  });

  it("plays the chord a slot shows after an answer: the one you named", () => {
    // ii was asked in slot 2; you named V there.
    const mine = ["IV", "V", "V"] as const;
    const { chords, events } = slotPlayback(C, 2, mine);
    expect(chords.map((c) => [c.numeral, c.slot])).toEqual([["V", 2]]);
    // Voiced as in "Your answer".
    const yours = chordsOf(answerPlayback(C, mine).events);
    expect(chordsOf(events)[0]).toEqual(yours[2]);
  });

  it("plays your answer as a progression, lighting your slots", () => {
    const { chords } = answerPlayback(C, ["IV", "IV", "V"]);
    expect(chords.map((c) => [c.numeral, c.slot])).toEqual([
      ["I", 0],
      ["IV", 1],
      ["IV", 2],
      ["V", 3],
    ]);
    expect(chords[0]?.label).toBe("Your answer");
    expect(chords[1]?.start).toBeCloseTo(CHORD_SPACING);
  });

  it("names the progression when it's replayed after an answer", () => {
    expect(questionPlayback(C).chords[0]?.label).toBeNull();
    expect(questionPlayback(C, "The progression").chords[0]?.label).toBe(
      "The progression",
    );
  });

  it("plays a numeral alone", () => {
    const { chords } = numeralPlayback(C, "vi");
    expect(chords.map((c) => c.numeral)).toEqual(["vi"]);
    expect(endOf(numeralPlayback(C, "vi"))).toBeCloseTo(LAST_CHORD_DURATION);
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
    for (const mode of MODES) {
      for (let step = 1; step <= 5; step++) {
        expect(chordsAt(mode, step).length).toBeGreaterThan(2);
      }
    }
  });
});

describe("borrowed chords against a major tonic", () => {
  it("spells and plays iv, ♭VI and ♭VII in root position in every key", () => {
    const names = {
      C: ["Fm", "A♭", "B♭"],
      Db: ["G♭m", "B𝄫", "C♭"],
      D: ["Gm", "B♭", "C"],
      Eb: ["A♭m", "C♭", "D♭"],
      E: ["Am", "C", "D"],
      F: ["B♭m", "D♭", "E♭"],
      "F#": ["Bm", "D", "E"],
      G: ["Cm", "E♭", "F"],
      Ab: ["D♭m", "F♭", "G♭"],
      A: ["Dm", "F", "G"],
      Bb: ["E♭m", "G♭", "A♭"],
      B: ["Em", "G", "A"],
    };
    const borrowed = ["iv", "VI", "VII"] as const;
    for (const tonic of TONICS) {
      const { mode } = progressionQuestion(
        "borrowed",
        tonic,
        chordsAt("borrowed", 3),
        5,
        seeded(),
      );
      expect(keyLabel(mode, tonic)).toBe(
        tonic.replace("b", "♭").replace("#", "♯") + " major",
      );
      expect(borrowed.map((n) => chordName(mode, tonic, n))).toEqual(
        names[tonic],
      );
      for (const voicing of VOICINGS) {
        const q = {
          mode,
          tonic,
          chords: ["I", ...borrowed, "I"] as const,
          voicing,
        };
        const { events } = questionPlayback(q);
        q.chords.forEach((n, i) => {
          const notes = events.slice(i * 4, i * 4 + 4);
          const pitches = notes.map((e) => e.note.replace(/\d/gu, ""));
          const triad = triadNotes(mode, tonic, n);
          expect(pitches[0]).toBe(triad[0]);
          expect(pitches.slice(1).sort()).toEqual(triad.sort());
          expect(notes.map((e) => e.midi)).toEqual(
            notes.map((e) => e.midi).sort((a, b) => a - b),
          );
          expect(notes.every((e) => e.midi >= 36 && e.midi <= 84)).toBe(true);
        });
      }
    }
    expect(triadNotes("major", "Db", "iv")).toEqual(["Gb", "Bbb", "Db"]);
    expect(triadNotes("major", "Db", "VI")).toEqual(["Bbb", "Db", "Fb"]);
  });

  it("keeps the same bass and lowers only the third from IV to iv", () => {
    const intro = introductionAt("borrowed", 2)!;
    for (const voicing of VOICINGS) {
      const { events } = phrasesPlayback(
        { ...C, voicing },
        intro.phrases,
        "slow",
      );
      const notes = events.map((e) => e.note);
      const major = notes.slice(0, 12);
      expect(major.slice(4, 8)).toContain("F3");
      expect(major.slice(4, 8).some((n) => n.startsWith("A"))).toBe(true);
      expect(notes.slice(12)).toEqual(major.map((n) => n.replace(/^A/, "Ab")));
    }
  });

  it("compares the learner's phrase then the exact replay at the original speed", () => {
    const q: ProgressionQuestion = {
      mode: "major",
      tonic: "Db",
      voicing: 2,
      chords: ["I", "iv", "VII", "I"],
    };
    const chosen = ["IV", "VII", "I"] as const;
    for (const speed of SPEEDS) {
      const mine = answerPlayback(q, chosen, speed);
      const asked = questionPlayback(q, "The progression", speed);
      const both = comparePlayback(q, chosen, speed);
      const start = endOf(mine) + PHRASE_GAP;
      expect(both.events).toEqual([
        ...mine.events,
        ...asked.events.map((e) => ({ ...e, time: start + e.time })),
      ]);
      expect(both.chords).toEqual([
        ...mine.chords.map((c) => ({ ...c, row: "mine" })),
        ...asked.chords.map((c) => ({
          ...c,
          start: start + c.start,
          row: "asked",
        })),
      ]);
      expect(both.chords.filter((c) => c.label).map((c) => c.label)).toEqual([
        "Your answer",
        "The progression",
      ]);
    }
  });
});
