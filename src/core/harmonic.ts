import { Interval, Note } from "tonal";
import {
  intervalQuestion,
  type IntervalName,
  type IntervalQuestion,
} from "./intervals";
import { drillOf, stepIntervals, stepNewest } from "./progress";
import { currentProgress, type QuizState } from "./quiz";
import { questionEvents, sequenceEvents } from "./schedule";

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

function separate(question: IntervalQuestion): IntervalQuestion {
  return { ...question, direction: "ascending" };
}

/** The learner has already heard the question together. */
export function splitNotes(question: IntervalQuestion) {
  return demonstration([separate(question), question], 1);
}

/** A card replays its own example. In the full preview, play the
 * familiar comparison just once, then break down the new sound. */
export function previewNotes(
  preview: HarmonicPreview,
  card?: IntervalQuestion,
) {
  const [first, second] = preview.examples;
  const show = (q: IntervalQuestion) => [q, separate(q), q];
  const questions = card
    ? show(card)
    : [...(preview.opening ? show(first) : [first]), ...show(second)];
  // About six seconds for the pair, five for a later introduction.
  return demonstration(questions, preview.opening ? 0.56 : 0.72);
}

/** Keep piano, captions and lights on the same clock, including the
 * separate attacks. Only the note being demonstrated lights up. */
function demonstration(questions: IntervalQuestion[], scale: number) {
  const { events, parts } = sequenceEvents(questions, 0.3);
  const steps = parts.flatMap(({ question, start }) => {
    const notes = questionEvents(question);
    if (question.direction === "harmonic") {
      return [{ time: start * scale, question, notes, caption: "Together" }];
    }
    return notes.map((note, i) => ({
      time: (start + note.time) * scale,
      question,
      notes: [note],
      caption: i === 0 ? "Lower note" : "Upper note",
    }));
  });
  return {
    events: events.map((event) => ({
      ...event,
      time: event.time * scale,
      duration: event.duration * scale,
    })),
    steps,
    end: parts.at(-1)!.end * scale,
  };
}

export type Demonstration = ReturnType<typeof demonstration>;
