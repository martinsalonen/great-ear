import { describe, expect, it } from "vitest";
import {
  CHORD_DRILLS,
  CHORD_LADDERS,
  INTRODUCED_AFTER,
  atChordPlace,
  chordPlaceOf,
  finalChordPlace,
  finalChordStep,
  goToChordStep,
  introducedAt,
  lastChordStep,
  newestAt,
  qualitiesAt,
  recordChordAnswer,
  type ChordStepProgress,
} from "./chordProgress";
import { GROUP_QUALITIES, differenceText, type ChordQuality } from "./chords";
import { NEWEST_ANSWERS, TO_MOVE_UP } from "./progress";

function answers(
  from: ChordStepProgress,
  quality: ChordQuality,
  count: number,
  level: "triads" | "sevenths" = "triads",
) {
  let progress = from;
  let last = recordChordAnswer(progress, level, { quality, correct: true });
  progress = last.progress;
  for (let i = 1; i < count; i++) {
    last = recordChordAnswer(progress, level, { quality, correct: true });
    progress = last.progress;
  }
  return last;
}

describe("the chord ladders", () => {
  it("go contrast first, diminished before augmented", () => {
    expect(CHORD_LADDERS.triads).toEqual(["M", "m", "dim", "aug"]);
    expect(CHORD_LADDERS.sevenths).toEqual(["7", "m7", "maj7", "m7b5", "dim7"]);
    expect(qualitiesAt("triads", 1)).toEqual(["M", "m"]);
    expect(qualitiesAt("triads", 3)).toEqual(GROUP_QUALITIES.triads);
    expect(qualitiesAt("sevenths", 2)).toEqual(["maj7", "m7", "7"]);
  });

  it("have 7 steps of 4 drills: 28", () => {
    expect(lastChordStep("triads") + lastChordStep("sevenths")).toBe(7);
    expect(CHORD_DRILLS).toHaveLength(4);
  });

  it("make both of step 1's qualities new, then one a step", () => {
    expect(newestAt("triads", 1)).toEqual(["M", "m"]);
    expect(newestAt("triads", 2)).toEqual(["dim"]);
    expect(newestAt("sevenths", 4)).toEqual(["dim7"]);
    expect(newestAt("triads", 4)).toEqual([]);
  });

  it("introduce each new quality after one a single note away", () => {
    for (const [added, from] of Object.entries(INTRODUCED_AFTER)) {
      expect(differenceText(from, added as ChordQuality)).not.toContain(
        " and ",
      );
    }
  });
});

describe("the chord drills", () => {
  it("go broken, together, inversions, then octaves", () => {
    expect(CHORD_DRILLS.map((d) => [d.sound, d.inversions, d.octave])).toEqual([
      ["broken", [0], 3],
      ["together", [0], 3],
      ["together", [0, 1, 2, 3], 3],
      ["together", [0, 1, 2, 3], null],
    ]);
  });
});

describe("recordChordAnswer", () => {
  it("needs 5 right on each of step 1's qualities (#161's review)", () => {
    const start = goToChordStep("triads", 1);
    const major = answers(start, "M", 20);
    expect(major.progress).toMatchObject({ drill: 0, points: TO_MOVE_UP });
    const both = answers(major.progress, "m", NEWEST_ANSWERS);
    expect(both.progress).toEqual(goToChordStep("triads", 1, 1));
    expect(both.drillReached).toBe(1);
  });

  it("brings in the next quality after a step's last drill", () => {
    const last = {
      ...goToChordStep("triads", 1, 3),
      newest: { M: 5, m: 5 },
    };
    const moved = answers(last, "M", TO_MOVE_UP);
    expect(moved.progress).toEqual(goToChordStep("triads", 2));
    expect(moved.added).toBe("dim");
  });

  it("completes a level", () => {
    const top = { ...goToChordStep("sevenths", 4, 3), newest: { dim7: 5 } };
    const done = answers(top, "maj7", TO_MOVE_UP, "sevenths");
    expect(done.completed).toBe(true);
    expect(done.progress.step).toBe(finalChordStep("sevenths"));
  });
});

describe("chord places", () => {
  it("go a drill at a time", () => {
    for (let place = 1; place <= finalChordPlace("triads"); place++) {
      expect(chordPlaceOf(atChordPlace("triads", place), "triads")).toBe(place);
    }
  });
});

describe("introducedAt", () => {
  it("names a step's new chord, or step 1's second, after its first", () => {
    expect(introducedAt("triads", 1)).toBe("m");
    expect(INTRODUCED_AFTER.m).toBe("M");
    expect(introducedAt("sevenths", 1)).toBe("m7");
    expect(INTRODUCED_AFTER.m7).toBe("7");
    expect(introducedAt("sevenths", 2)).toBe("maj7");
    expect(introducedAt("triads", 4)).toBeNull();
  });
});
