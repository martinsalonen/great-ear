import { MELODY_DEGREES, MELODY_STEPS } from "./melodies";
import {
  MELODY_POINTS,
  RECALL_STREAK,
  adjacentDrill,
  readyToAdvance,
  startDrill,
  type MelodyProgress,
} from "./melodyProgress";
import {
  startMelodyCourse,
  type MelodyQuizState,
  type MelodyStats,
  type MelodyTally,
} from "./melodyQuiz";
import { NEWEST_ANSWERS } from "./progress";

/** A visit starts a fresh question. Leave partial answers, playback,
 * recent phrases and missed degrees in the session that heard them. */
export interface SavedMelodies {
  version: 1;
  progress: MelodyProgress;
  stats: MelodyStats;
}

export function toSavedMelodies({
  progress,
  stats,
}: MelodyQuizState): SavedMelodies {
  return { version: 1, progress, stats };
}

function fields(data: unknown): Record<string, unknown> {
  return data !== null && typeof data === "object"
    ? (data as Record<string, unknown>)
    : {};
}

function count(value: unknown, limit = Number.MAX_SAFE_INTEGER): number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0
    ? Math.min(value, limit)
    : 0;
}

function readTally(data: unknown): MelodyTally {
  const saved = fields(data);
  const answered = count(saved.answered);
  const correct = count(saved.correct);
  return correct <= answered
    ? { answered, correct }
    : { answered: 0, correct: 0 };
}

function readProgress(data: unknown): MelodyProgress {
  const saved = fields(data);
  const step = count(saved.step);
  const rules = MELODY_STEPS[step - 1];
  if (!rules || (saved.drill !== "practice" && saved.drill !== "recall")) {
    return startDrill();
  }
  const completed = count(saved.completed);
  const progress: MelodyProgress = {
    step,
    drill: saved.drill,
    completed,
    points: count(saved.points, MELODY_POINTS),
    target: rules.target === null ? 0 : count(saved.target, NEWEST_ANSWERS),
    streak:
      saved.drill === "recall"
        ? count(saved.streak, Math.min(RECALL_STREAK, completed))
        : 0,
  };
  // The quiz advances before saving. Only the very last drill can have
  // all its requirements met in a valid save.
  if (readyToAdvance(progress) && adjacentDrill(progress, 1)) {
    return startDrill(step, saved.drill);
  }
  return progress;
}

export function fromSavedMelodies(
  data: unknown,
  random: () => number = Math.random,
): MelodyQuizState | null {
  const saved = fields(data);
  if (saved.version !== 1) return null;
  const stats = fields(saved.stats);
  const degrees = fields(stats.degrees);
  const restored: MelodyStats = { degrees: {}, tunes: readTally(stats.tunes) };
  for (const d of MELODY_DEGREES) {
    const tally = readTally(degrees[d]);
    if (tally.answered) restored.degrees[d] = tally;
  }
  return startMelodyCourse(random, readProgress(saved.progress), restored);
}
