import { keyName } from "../core/degrees";
import type { Tonic } from "../core/intervals";
import { melodyLabel } from "../core/melodies";
import type { MemoryQuestion } from "../core/memoryQuiz";
import type { MemoryCue } from "../core/memorySchedule";

// The tonic is between G3 and F#4. Positions count letter steps from middle C.
const signatures: Record<Tonic, number> = {
  C: 0,
  Db: -5,
  D: 2,
  Eb: -3,
  E: 4,
  F: -1,
  "F#": 6,
  G: 1,
  Ab: -4,
  A: 3,
  Bb: -2,
  B: 5,
};
function Signature({ fifths }: { fifths: number }) {
  const sharp = fifths > 0;
  const order = sharp ? [0, 3, -1, 2, 5, 1] : [4, 1, 5, 2, 6];
  return (
    <g fill="none" stroke="currentColor" strokeWidth="1.5">
      {order.slice(0, Math.abs(fifths)).map((offset, i) => (
        <path
          key={i}
          transform={`translate(${42 + i * 9} ${24 + 5 * offset})`}
          d={
            sharp
              ? "M-1.6 -8v17 M1.6 -9v17 M-3.5 -2l7 -2m-7 7l7 -2"
              : "M-1.8 -11v15c9 -6 5 -10 0 -6c3 -2 6 0 0 6"
          }
        />
      ))}
    </g>
  );
}
function Note({
  position,
  up,
  last,
  offset,
}: {
  position: number;
  up: boolean;
  last: boolean;
  offset: number;
}) {
  const y = 74 - 5 * position;
  return (
    <g
      transform={`translate(${offset} ${y})`}
      stroke="currentColor"
      strokeWidth="1.6"
    >
      <ellipse
        rx="5.6"
        ry="3.7"
        transform="rotate(-18)"
        fill={last ? "var(--sheet)" : "currentColor"}
      />
      <path d={up ? "M5.2 -1v-26" : "M-5.2 1v26"} />
    </g>
  );
}

/** Keep one column per beat. Only seconds need staggered noteheads. */
export function MemoryStaff({
  question,
  cue,
}: {
  question: MemoryQuestion;
  cue: MemoryCue | null;
}) {
  const { first, second, changed, tonic } = question;
  const fifths = signatures[tonic];
  const base = "GABCDEF".indexOf(tonic.charAt(0)) - 3;
  const start = 40 + Math.abs(fifths) * 9;
  const step = (340 - start) / first.length;
  return (
    <div
      className="memory-sheet"
      role="img"
      aria-label={`${keyName(tonic, "major")}. First tune, ${first.map(melodyLabel).join(", ")}. Second tune, ${second.map(melodyLabel).join(", ")}. Note ${changed + 1} changed.`}
    >
      <div className="memory-legend">
        <span className="first">First tune</span>
        <span className="second">Second tune</span>
      </div>
      <svg viewBox="0 -5 352 124" aria-hidden="true">
        <rect
          x={start + step * changed}
          width={step}
          height="112"
          rx="10"
          className="memory-band"
        />
        <path
          fill="none"
          stroke="currentColor"
          strokeOpacity=".53"
          d="M8 24H344M8 34H344M8 44H344M8 54H344M8 64H344M340 24V64M343 24V64"
        />
        <g transform="translate(6 2) scale(1.11)" fill="currentColor">
          <path
            d="M18 51.8C5 46.5 18 32 25 43.5C30.4 54 15 62.5 7.7 52C-3 36.2 33.2 29 18.5 5.1C11 9.6 12 21.3 14.4 32.3L20 63.5C21.4 72.2 10.1 74.2 9.8 67.2"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.65"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path d="M18.5 5C25 22 5 29 4 41C2 49 8 55 11 55.8C-1 38 29.5 33 21.7 11Z M18 52C10.7 43 23 39 25.8 48C26 32 6.4 43.8 18 52Z" />
          <circle cx="12" cy="66" r="3.45" />
        </g>
        <Signature fifths={fifths} />
        {first.map((d, i) => {
          const a = base + d - 1,
            b = base + second[i]! - 1;
          const last = i === first.length - 1,
            split = Math.abs(a - b) === 1 ? 5.4 : 0;
          const on = cue?.slot === i;
          return (
            <g
              key={i}
              transform={`translate(${start + step * (i + 0.5)} 0)`}
              data-slot={i}
            >
              {on && (
                <circle
                  cx="0"
                  cy={74 - 5 * (cue.row === "first" ? a : b)}
                  r="12"
                  fill="var(--memory-light)"
                />
              )}
              {[0, -2]
                .filter((p) => Math.min(a, b) <= p)
                .map((p) => (
                  <path
                    key={p}
                    stroke="currentColor"
                    d={`M${-9 - split} ${74 - 5 * p}h${18 + 2 * split}`}
                  />
                ))}
              {i !== changed ? (
                <Note position={a} last={last} up={a < 6} offset={0} />
              ) : (
                <>
                  <g className="first">
                    <Note position={a} last={last} up={a > b} offset={-split} />
                  </g>
                  <g className="second">
                    <Note position={b} last={last} up={b > a} offset={split} />
                  </g>
                </>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
