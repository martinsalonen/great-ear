import { useId } from "react";
import "./DegreePaper.css";

// The label sits just above the front of the key. Its top edge is also
// where the tint reaches full strength, in all three label modes.
function labelBox(height: number, black: boolean, twoLines: boolean) {
  const h = twoLines ? 23.6 : 16.5;
  return {
    w: black ? 13.25 : 16.35,
    h,
    top: height - (black ? 3.15 : 2.6) - h,
  };
}

export function DegreeWash({
  x,
  width,
  height,
  black,
  twoLines,
}: {
  x: number;
  width: number;
  height: number;
  black: boolean;
  twoLines: boolean;
}) {
  const id = useId();
  const edge = labelBox(height, black, twoLines).top / height;
  const amount = black ? 0.33 : 0.63;
  return (
    <>
      <defs>
        <linearGradient id={id} x2="0%" y2="100%">
          <stop offset={0.06} stopOpacity={0} />
          <stop offset={edge * 0.52} stopOpacity={amount * 0.31} />
          <stop offset={edge} stopOpacity={amount} />
          <stop offset={0.96} stopOpacity={amount * 0.79} />
          <stop offset={1} stopOpacity={amount * 0.25} />
        </linearGradient>
      </defs>
      <path
        className="degree-wash"
        pointerEvents="none"
        d={`M${x + 0.5} 1h${width - 1}v${height - 2.6}h-${width - 1}Z`}
        fill={`url(#${id})`}
      />
    </>
  );
}

export function DegreePaper({
  x,
  height,
  black,
  twoLines,
  index,
}: {
  x: number;
  height: number;
  black: boolean;
  twoLines: boolean;
  index: number;
}) {
  const id = useId();
  const { w, h, top } = labelBox(height, black, twoLines);
  // A fixed angle per position keeps the paper still while the notes play.
  const tilt =
    [
      -0.92, 0.31, 0.71, -0.58, -0.31, 0.65, -0.37, 0.68, -0.82, 0.14, 0.51,
      -0.41, 0.61,
    ][index] ?? 0;
  const shape = { width: w, height: h, rx: 1.1 };
  return (
    <g
      className="degree-paper"
      transform={`translate(${x - w / 2} ${top}) rotate(${tilt} ${w / 2} ${h / 2})`}
    >
      <defs>
        <linearGradient id={id + "-light"} x2="15%" y2="100%">
          <stop stopColor="#fffdf3" stopOpacity={0.48} />
          <stop offset={0.08} stopColor="#fffdef" stopOpacity={0.12} />
          <stop offset={0.7} stopColor="#fff8e6" stopOpacity={0.06} />
          <stop offset={1} stopColor="#97652f" stopOpacity={0.055} />
        </linearGradient>
        <radialGradient
          id={id}
          cx={index % 3 === 0 ? "5%" : "97%"}
          cy={index % 2 === 0 ? "95%" : "3%"}
          r="36%"
        >
          <stop stopColor="#fffdf5" stopOpacity={0.38} />
          <stop offset={1} stopColor="#fffdf5" stopOpacity={0} />
        </radialGradient>
      </defs>
      <rect {...shape} y={0.42} fill="#523812" opacity={0.23} />
      <rect {...shape} fill="var(--paper)" />
      <rect {...shape} fill={`url(#${id}-light)`} />
      <rect
        {...shape}
        fill={`url(#${id})`}
        stroke="#674712"
        strokeWidth={0.22}
        strokeOpacity={0.32}
      />
      <path
        d={`M.8 ${h - 0.55} H${w - 0.8}`}
        stroke="var(--print)"
        strokeWidth={1.04}
        strokeLinecap="round"
        opacity={0.8}
      />
    </g>
  );
}
