import {
  cadenceEvents,
  NOTE_START,
  QUARTER,
  COMPARE_GAP,
} from "./degreeSchedule";
import { midiOf, placeNote } from "./degrees";
import {
  melodyLabel,
  melodyStep,
  type MelodyDegree,
  type Tune,
} from "./melodies";
import type { MelodyQuestion, MelodyQuizState } from "./melodyQuiz";
import type { NoteEvent } from "./schedule";

/** Label only the introduction. The question cues light the slots
 * without revealing the answers. */
export interface MelodyPlayback {
  events: NoteEvent[];
  cues: { start: number; slot: number | null; label: string | null }[];
  /** Seconds until the first question note, or null for comparisons. */
  hearingAt: number | null;
  end: number;
}

function blank(): MelodyPlayback {
  return { events: [], cues: [], hearingAt: null, end: 0 };
}

function phrase(
  playback: MelodyPlayback,
  question: Pick<MelodyQuestion, "tonic">,
  tune: Tune,
  start: number,
  example = false,
  firstSlot = 0,
) {
  tune.forEach((degree, i) => {
    const note = placeNote(
      question.tonic,
      degree === 8 ? { degree: 1, octave: 1 } : { degree, octave: 0 },
    );
    const time = start + i * QUARTER;
    const duration = (i === tune.length - 1 ? 2 : 0.9) * QUARTER;
    playback.events.push({ note, midi: midiOf(note), time, duration });
    playback.cues.push({
      start: time,
      slot: example ? null : firstSlot + i,
      label: example ? melodyLabel(degree) : null,
    });
    playback.end = time + duration;
  });
}

/** Set the key before any labelled examples. Only the tune uses a hearing. */
export function questionPlayback({
  question,
  hearings,
  lastResult,
}: Pick<
  MelodyQuizState,
  "question" | "hearings" | "lastResult"
>): MelodyPlayback {
  if (lastResult) return tunePlayback(question);
  if (hearings > 0) return { ...tunePlayback(question), hearingAt: 0 };
  const playback = blank();
  playback.events = cadenceEvents(question);
  let start = NOTE_START;
  if (question.introduce) {
    for (const example of melodyStep(question.step).examples) {
      phrase(playback, question, example, start, true);
      start = playback.end + COMPARE_GAP;
    }
  }
  playback.hearingAt = start;
  phrase(playback, question, question.notes, start);
  return playback;
}

/** Replay the melody or the completed answer with exactly the same timing. */
export function tunePlayback(
  question: Pick<MelodyQuestion, "tonic" | "notes">,
  tune: Tune = question.notes,
): MelodyPlayback {
  const playback = blank();
  phrase(playback, question, tune, 0);
  return playback;
}

export function notePlayback(
  question: MelodyQuestion,
  degree: MelodyDegree,
  slot: number,
): MelodyPlayback {
  const playback = blank();
  phrase(playback, question, [degree], 0, false, slot);
  return playback;
}
