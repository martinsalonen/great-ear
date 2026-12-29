import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { askMemory, readMemory } from "../core/memoryQuiz";
import { memoryPitchPlayback } from "../core/memorySchedule";
import { MemoryStaff } from "./MemoryStaff";

const example = askMemory(readMemory(null));
const pair = {
  ...example.question,
  first: [1, 2, 3, 8] as const,
  second: [1, 2, 5, 8] as const,
};

describe("Musical memory staff", () => {
  it.each([
    // Key, middle C relative placement of Do, lower and upper Do in MIDI, number of sharps or flats.
    ["C", 74, 60, 0],
    ["Db", 69, 61, -5],
    ["D", 69, 62, 2],
    ["Eb", 64, 63, -3],
    ["E", 64, 64, 4],
    ["F", 59, 65, -1],
    ["F#", 59, 66, 6],
    ["G", 89, 55, 1],
    ["Ab", 84, 56, -4],
    ["A", 84, 57, 3],
    ["Bb", 79, 58, -2],
    ["B", 79, 59, 5],
  ] as const)(
    "keeps %s in the octave of the recording",
    (tonic, y, midi, fifths) => {
      const question = { ...pair, tonic };
      const svg = renderToStaticMarkup(
        <MemoryStaff question={question} cue={null} />,
      );
      // Each beat owns its noteheads, including the two alternatives at position 3.
      const [intro, low, , change, high] = svg.split(/data-slot="[0-9]"/);
      expect(intro!.match(/M-1\.6 -8v17/g) ?? []).toHaveLength(
        Math.max(0, fifths),
      );
      expect(intro!.match(/M-1\.8 -11v15/g) ?? []).toHaveLength(
        Math.max(0, -fifths),
      );
      expect(low).toContain(`translate(0 ${y})`);
      expect(high).toContain(`translate(0 ${y - 35})`);
      expect(change).toContain(`translate(0 ${y - 10})`);
      expect(change).toContain(`translate(0 ${y - 20})`);
      expect(low!.includes("M-9 74h18")).toBe(y >= 74);
      expect(low!.includes("M-9 84h18")).toBe(y >= 84);
      for (const [row, slot, pitch] of [
        ["first", 0, midi],
        ["first", 2, midi + 4],
        ["second", 2, midi + 7],
        ["second", 3, midi + 12],
      ] as const) {
        const sound = memoryPitchPlayback(question, { row, slot });
        expect(sound.events).toHaveLength(1);
        expect(sound.events[0]).toMatchObject({ midi: pitch, time: 0 });
        expect(sound.cues).toEqual([{ time: 0, row, slot, single: true }]);
      }
    },
  );
});
