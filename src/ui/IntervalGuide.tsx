import { useRef } from "react";
import type { IntervalQuestion } from "../core/intervals";
import { questionEvents, type KeyNote } from "../core/schedule";
import { intervalNote, type LabelMode } from "./intervalLabels";

export function LabelSettings({
  mode,
  change,
}: {
  mode: LabelMode;
  change: (mode: LabelMode) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        type="button"
        className="label-gear"
        aria-label="Note labels"
        aria-haspopup="dialog"
        title="Note labels"
        onClick={() => dialog.current?.showModal()}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M10 2h4l.6 2.5 1.8.8 2.2-1.3 2 2.2-1.1 2.3.8 1.8L23 11v3l-2.7.5-.8 1.9 1.1 2-2.2 2.2-2-1.1-1.9.8L14 23h-4l-.5-2.7-1.9-.8-2 1.1-2.2-2.2 1.1-2-.8-1.9L1 14v-3l2.7-.7.8-1.8-1.1-2.3L5.5 4l2.1 1.3 1.8-.8Z" />
          <circle cx="12" cy="12.3" r="3.5" />
        </svg>
        <span>Labels</span>
      </button>
      <dialog
        ref={dialog}
        className="label-options"
        aria-labelledby="label-title"
        onClick={(event) => {
          if (event.target === event.currentTarget) dialog.current?.close();
        }}
      >
        <div>
          <form method="dialog">
            <strong id="label-title">Note labels</strong>
            <button aria-label="Close">×</button>
          </form>
          {(
            [
              ["solfege", "Solfège", "Do"],
              ["numbers", "Numbers", "1"],
              ["both", "Both", "Do 1"],
            ] as const
          ).map(([value, label, sample]) => (
            <button
              type="button"
              key={value}
              aria-pressed={mode === value}
              onClick={() => {
                change(value);
                dialog.current?.close();
              }}
            >
              <span aria-hidden="true">{sample}</span>
              {label}
              {mode === value && <b aria-hidden="true">✓</b>}
            </button>
          ))}
          <p>
            Intervals count up from the lower note, even when you hear it last.
          </p>
        </div>
      </dialog>
    </>
  );
}

// A fixed illustration. Its shape must never depend on the hidden pitches.
export function ListeningWave({ active }: { active: boolean }) {
  return (
    <svg
      viewBox="0 0 360 112"
      className={active ? "listening-wave active" : "listening-wave"}
      aria-hidden="true"
    >
      {["teal", "coral"].map((tone, i) => (
        <g key={tone} className={tone}>
          {Array.from({ length: 28 }, (_, index) => {
            const t = index / 27;
            const y = i ? -33 + t * 48 : 12 + t * 45;
            return (
              <path
                key={index}
                d={`M0 56 C68 56 65 ${56 + y} 126 ${56 - y * 0.42} S185 ${56 + y * 1.12} 239 ${56 - y * 0.1} S304 ${56 + y * 0.48} 360 56`}
              />
            );
          })}
        </g>
      ))}
    </svg>
  );
}

export function IntervalReadout({
  pair,
  labels,
  tapped,
}: {
  pair: IntervalQuestion;
  labels: LabelMode;
  tapped: KeyNote | null;
}) {
  const events = questionEvents(pair);
  const distance = Math.abs(events[1]!.midi - events[0]!.midi);
  const low = Math.min(events[0]!.midi, events[1]!.midi);
  const root = intervalNote(0, labels, pair.root, pair.root);
  const upper = intervalNote(distance, labels, pair.root, pair.top);
  const key =
    tapped && tapped.midi >= low
      ? intervalNote(tapped.midi - low, labels, pair.root, tapped.note)
      : null;
  return (
    <div className="interval-readout">
      {tapped ? (
        <span className="solo-note">
          {tapped.note.replaceAll("#", "♯").replaceAll("b", "♭")}{" "}
          {key && (
            <>
              {key.name} {key.number}
            </>
          )}
        </span>
      ) : (
        <>
          <span>
            <b>
              {root.name} {root.number}
            </b>{" "}
            <span className="pitch-name">
              · {pair.root.replaceAll("#", "♯").replaceAll("b", "♭")}
            </span>
          </span>
          <span>
            {distance} {distance === 1 ? "semitone" : "semitones"}
          </span>
          <span>
            <b>
              {upper.name} {upper.number}
            </b>{" "}
            <span className="pitch-name">
              · {pair.top.replaceAll("#", "♯").replaceAll("b", "♭")}
            </span>
          </span>
        </>
      )}
    </div>
  );
}
