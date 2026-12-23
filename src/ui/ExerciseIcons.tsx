function Eyes({ x, y }: { x: number; y: number }) {
  return (
    <g fill="var(--exercise-bg)">
      <ellipse cx={x - 4} cy={y} rx="1.65" ry="2.5" />
      <ellipse cx={x + 4} cy={y} rx="1.65" ry="2.5" />
    </g>
  );
}

function Note({ x, y }: { x: number; y: number }) {
  return (
    <g className="beat">
      <ellipse
        cx={x}
        cy={y}
        rx="13"
        ry="10"
        transform={`rotate(-22 ${x} ${y})`}
      />
      <path
        d={`M${x + 11} ${y - 2}v-23`}
        stroke="currentColor"
        strokeWidth="4"
      />
      <Eyes x={x} y={y} />
    </g>
  );
}

function IntervalsIcon() {
  return (
    <>
      <path
        d="M19 48Q24 23 51 24"
        fill="none"
        stroke="currentColor"
        strokeDasharray="1 7"
        strokeWidth="3"
      />
      <Note x={20} y={58} />
      <Note x={58} y={33} />
    </>
  );
}

function ChordsIcon() {
  return (
    <g className="beat">
      <path d="M51 58V8" stroke="currentColor" strokeWidth="4" />
      {[60, 42, 24].map((y) => (
        <g key={y}>
          <ellipse
            cx="39"
            cy={y}
            rx="14"
            ry="10"
            transform={`rotate(-17 39 ${y})`}
            opacity={y === 42 ? 0.75 : 1}
          />
          <Eyes x={39} y={y} />
        </g>
      ))}
      <path
        d="M12 30l6 4m-9 9h7m45-4 6-5m-6 14 8 1"
        stroke="currentColor"
        strokeWidth="3.5"
      />
    </g>
  );
}

function Triad({ x, y }: { x: number; y: number }) {
  return (
    <g className="beat">
      <circle cx={x} cy={y - 18} r="8" />
      <circle cx={x} cy={y} r="8" />
      <circle cx={x} cy={y + 18} r="8" />
      <g transform={`translate(${x} ${y}) scale(.8)`}>
        <Eyes x={0} y={0} />
      </g>
    </g>
  );
}

function ProgressionsIcon() {
  return (
    <>
      <Triad x={14} y={43} />
      <Triad x={40} y={32} />
      <Triad x={66} y={39} />
    </>
  );
}

function DegreesIcon() {
  return (
    <>
      <path
        d="M9 65H28V50H47V35H69"
        stroke="currentColor"
        strokeWidth="5"
        strokeLinejoin="round"
        fill="none"
      />
      <g className="beat">
        <ellipse cx="57" cy="20" rx="12" ry="9" transform="rotate(-20 57 20)" />
        <Eyes x={57} y={20} />
      </g>
    </>
  );
}

function MelodiesIcon() {
  return (
    <g transform="translate(0 6) scale(.8)">
      <Note x={16} y={65} />
      <Note x={49} y={32} />
      <Note x={82} y={50} />
    </g>
  );
}

function MemoryIcon() {
  return (
    <g transform="translate(0 1) scale(.8)">
      <Note x={20} y={56} />
      <Note x={76} y={40} />
      <path
        d="M56 59v18m-8-8 8 8 8-8"
        fill="none"
        stroke="currentColor"
        strokeWidth="4"
      />
    </g>
  );
}

const ICONS = {
  intervals: IntervalsIcon,
  chords: ChordsIcon,
  progressions: ProgressionsIcon,
  degrees: DegreesIcon,
  melodies: MelodiesIcon,
  memory: MemoryIcon,
};

export type Exercise = keyof typeof ICONS;

export function ExerciseIcon({ exercise }: { exercise: Exercise }) {
  const Icon = ICONS[exercise];
  return (
    <svg
      className="exercise-icon"
      viewBox="0 0 80 80"
      aria-hidden="true"
      strokeLinecap="round"
    >
      <Icon />
    </svg>
  );
}
