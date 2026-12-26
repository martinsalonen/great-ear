import { Interval, Note } from "tonal";
import {
  intervalQuestion,
  type IntervalName,
  type IntervalQuestion,
} from "./intervals";
import { drillOf, stepIntervals, stepNewest } from "./progress";
import { currentProgress, type QuizState } from "./quiz";
import {
  harmonicEvents,
  melodicEvents,
  NOTE_SPACING,
  NOTE_DURATION,
} from "./schedule";

/** The opening pair is new on both sides. Later only the second is new. */
export interface HarmonicPreview {
  examples: [IntervalQuestion, IntervalQuestion];
  opening: boolean;
}

/** Compare only with choices the learner will see in this step. */
function neighbour(focus: IntervalName, choices: IntervalName[]): IntervalName {
  const size = (name: IntervalName) => Interval.semitones(name)!;
  const distance = (name: IntervalName) => Math.abs(size(name) - size(focus));
  const sameNumber = (name: IntervalName) => Number(name[0] === focus[0]);
  return choices
    .filter((name) => name !== focus)
    .sort(
      (a, b) =>
        distance(a) - distance(b) ||
        sameNumber(b) - sameNumber(a) ||
        size(a) - size(b),
    )[0]!;
}

export function exampleRoot(question: IntervalQuestion) {
  const chroma = Note.chroma(question.root)!;
  return chroma >= 3 && chroma <= 9 ? "C3" : "F#3";
}

/** Use the middle register and a pitch class at least three semitones
 * away. Neither the answer nor a draw from the question picker is needed. */
export function previewFor(state: QuizState): HarmonicPreview | null {
  if (!state.progressive || state.sound !== "harmonic") return null;
  const progress = currentProgress(state);
  const choices = stepIntervals(state.scale, progress.step);
  const focus = stepNewest(progress, state.scale);
  if (!focus || !choices.includes(focus)) return null;
  const root = exampleRoot(state.question);
  const example = (name: IntervalName) =>
    intervalQuestion(root, name, "harmonic", true);
  return {
    examples: [example(neighbour(focus, choices)), example(focus)],
    opening: progress.step === 1,
  };
}

/** Existing saves have no "heard the introduction" flag. Any harmonic
 * answer, including in Free practice, is enough to skip the first lesson. */
export function firstHarmonicLesson(state: QuizState): boolean {
  const progress = currentProgress(state);
  return (
    state.progressive &&
    state.sound === "harmonic" &&
    state.scale === "major" &&
    progress.step === 1 &&
    drillOf(progress, state.scale, state.sound) === 0 &&
    !Object.values(state.tally.harmonic).some(({ answered }) => answered > 0)
  );
}

/** One example at a time. Introduce the fifth first, then lead with the
 * new interval whenever the learner earns a later step. */
export function firstExample(lesson: HarmonicPreview) {
  return lesson.examples[lesson.opening ? 0 : 1];
}

/** Shorten just the lead-in. The final pair always uses the same pitches,
 * volume and duration as the question. Keep the readout harmonic while
 * the audio cues pick out each key individually. */
export function splitNotes(
  question: IntervalQuestion,
  pace: "slow" | "example" | "feedback" = "slow",
) {
  // Three equal subdivisions. Only the last one rings out.
  const spacing = { feedback: 0.375, example: 0.55, slow: NOTE_SPACING }[pace];
  const together = 2 * spacing;
  const lead = melodicEvents({ ...question, direction: "ascending" }).map(
    (note, i) => ({
      ...note,
      time: i * spacing,
      duration: spacing * (NOTE_DURATION / NOTE_SPACING),
    }),
  );
  const pair = harmonicEvents(question).map((note) => ({
    ...note,
    time: together,
  }));
  const steps = [
    { time: 0, question, notes: [lead[0]!], caption: "Lower note" },
    { time: lead[1]!.time, question, notes: [lead[1]!], caption: "Upper note" },
    { time: together, question, notes: pair, caption: "Together" },
  ];
  return {
    events: [...lead, ...pair],
    steps,
    end: together + pair[0]!.duration,
  };
}

export type Demonstration = ReturnType<typeof splitNotes>;
