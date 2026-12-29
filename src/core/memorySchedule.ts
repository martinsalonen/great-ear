import { COMPARE_GAP } from "./degreeSchedule";
import { tunePlayback } from "./melodySchedule";
import type { MemoryQuestion } from "./memoryQuiz";
import type { NoteEvent } from "./schedule";

export type MemoryRow = "first" | "second";
export interface MemoryCue {
  time: number;
  row: MemoryRow;
  slot: number | null;
  single?: boolean;
}

/** Both tunes share a single audio clock. Compare keeps the original slot
 * numbers and includes one neighbour on each available side. */
export function memoryPlayback(question: MemoryQuestion, compare = false) {
  const { changed, tonic } = question;
  const from = compare ? Math.max(0, changed - 1) : 0;
  const to = compare ? changed + 2 : question.first.length;
  const events: NoteEvent[] = [];
  const cues: MemoryCue[] = [];
  let end = 0;
  for (const row of ["first", "second"] as const) {
    const start = row === "first" ? 0 : end + COMPARE_GAP;
    const phrase = tunePlayback({
      tonic,
      notes: question[row].slice(from, to),
    });
    phrase.events.forEach((event, i) => {
      const time = start + event.time;
      events.push({ ...event, time });
      cues.push({ time, row, slot: from + i });
    });
    end = start + phrase.end;
    if (row === "first") cues.push({ time: end, row, slot: null });
  }
  return { events, cues, end };
}

/** A tap after grading plays just that pitch, at the octave heard in the tune. */
export function memoryPitchPlayback(
  question: MemoryQuestion,
  { row, slot }: { row: MemoryRow; slot: number },
) {
  const { events, end } = tunePlayback({
    tonic: question.tonic,
    notes: [question[row][slot]!],
  });
  return { events, end, cues: [{ row, slot, time: 0, single: true }] };
}
