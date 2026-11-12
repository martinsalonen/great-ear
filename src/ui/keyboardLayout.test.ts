import { describe, expect, it } from "vitest";
import { keyRange } from "../core/degrees";
import { TONICS } from "../core/intervals";
import { WHITE_KEYS, isWhite, keysFrom } from "./keyboardLayout";

describe("keysFrom", () => {
  it("draws white keys from the one at or below the lowest note", () => {
    const { whites, blacks } = keysFrom(60, 3); // C4: C, D, E
    expect(whites).toEqual([60, 62, 64]);
    expect(blacks).toEqual([61, 63]);
    expect(keysFrom(61, 2).whites).toEqual([60, 62]); // C#4 starts on C4
  });

  it("shows every note of a question, in every key, with the same size", () => {
    for (const tonic of TONICS) {
      const { low, high } = keyRange(tonic);
      const { whites, blacks } = keysFrom(low);
      expect(whites).toHaveLength(WHITE_KEYS);
      const shown = [...whites, ...blacks];
      for (let midi = low; midi <= high; midi++) {
        expect(shown).toContain(midi);
      }
    }
  });

  it("knows the white keys", () => {
    expect([60, 61, 62, 63, 64, 65].map(isWhite)).toEqual([
      true,
      false,
      true,
      false,
      true,
      true,
    ]);
  });
});
