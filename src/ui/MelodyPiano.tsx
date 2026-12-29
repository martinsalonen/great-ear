import {
  displayNote,
  keyScale,
  midiOf,
  semitones,
  tonicNote,
} from "../core/degrees";
import { spellKey } from "../core/keys";
import {
  MELODY_DEGREES,
  melodyLabel,
  melodyStep,
  type MelodyDegree,
} from "../core/melodies";
import { canEnter, type MelodyQuizState } from "../core/melodyQuiz";
import type { LabelMode } from "./intervalLabels";
import { Keyboard } from "./Keyboard";
import { melodyText } from "./melodyText";

export function MelodyPiano({
  quiz,
  mode,
  sounding,
  selected,
  onPick,
  onPitch,
}: {
  quiz: MelodyQuizState;
  mode: LabelMode;
  sounding: number | null;
  selected: number;
  onPick: (degree: MelodyDegree) => void;
  onPitch: (note: string) => void;
}) {
  const { question, lastResult, entered } = quiz;
  const { degrees } = melodyStep(question.step);
  const low = midiOf(tonicNote(question.tonic));
  const scale = keyScale(question.tonic, "major");
  const pitch = (midi: number) => spellKey(midi, scale);
  const degreeAt = (midi: number) =>
    MELODY_DEGREES.find((d) => midi - low === (d === 8 ? 12 : semitones(d)));
  const active = (midi: number) => {
    const d = degreeAt(midi);
    return d && degrees.includes(d) ? d : undefined;
  };
  const difference = lastResult?.correct[selected] === false;
  const label = sounding === null ? null : displayNote(pitch(sounding));
  const hint = lastResult
    ? difference
      ? "Note " + (selected + 1) + " · Tap any key"
      : "Tap any key"
    : canEnter(quiz)
      ? "Tap the notes"
      : quiz.playback !== "idle"
        ? "Listening"
        : degrees.length + " active keys";
  return (
    <div className="degree-board printed-keys keep-labels">
      <div className="piano-rail">
        {label ? <span className="degree-pitch">{label}</span> : hint}
      </div>
      <div className="degree-keys">
        <Keyboard
          low={low}
          lit={[]}
          playable={{
            pressed: sounding,
            initialFocus: low,
            name: (midi) => {
              const d = degreeAt(midi);
              return d ? melodyLabel(d) : displayNote(pitch(midi));
            },
            disabled: (midi) =>
              !lastResult && (!canEnter(quiz) || !active(midi)),
            play: (midi) => {
              if (lastResult) onPitch(pitch(midi));
              else {
                const d = active(midi);
                if (d) onPick(d);
              }
            },
          }}
          guide={(midi) => {
            const degree = degreeAt(midi);
            if (!degree) return undefined;
            return {
              ...melodyText(degree, mode),
              degree: active(midi) ? String(degree) : undefined,
              sounding: midi === sounding,
              hideCheck: true,
              role: !difference
                ? undefined
                : entered[selected] === degree
                  ? "mistake"
                  : question.notes[selected] === degree
                    ? "target"
                    : undefined,
            };
          }}
        />
      </div>
    </div>
  );
}
