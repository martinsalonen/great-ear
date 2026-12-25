function IntervalsIcon() {
  return (
    <>
      <path
        d="M23 20h3m6 0h3m24 36h3m6 0h3"
        fill="none"
        stroke="#52b8a2"
        strokeWidth="2.4"
      />
      <path
        d="M47 22v32m-5.8-26 5.8-7 5.8 7m-11.6 20 5.8 7 5.8-7"
        fill="none"
        stroke="#084f4d"
        strokeWidth="3.8"
      />
      <g>
        <g transform="translate(23 56)">
          <circle r="15.7" fill="#107972" />
          <path
            d="M5-5.8C1-10-6-7.5-6 0s7 10 11 5.8"
            fill="none"
            stroke="#fff9ed"
            strokeWidth="3.8"
          />
        </g>
      </g>
      <g>
        <g transform="translate(71 20)">
          <circle r="15.7" fill="#ce4b20" />
          <path
            d="M5-5.8C1-10-6.7-7.4-6.7 0s7.3 10.1 12.5 5.2V1H1.5"
            fill="none"
            stroke="#fff9ed"
            strokeWidth="3.8"
          />
        </g>
      </g>
    </>
  );
}

function ChordsIcon() {
  return (
    <g transform="rotate(-7 47 38)">
      <rect x="11" y="14" width="72" height="50" rx="5" fill="#084f4d" />
      {[
        "#b7e5d6",
        "#fff9ed",
        "#b7e5d6",
        "#fff9ed",
        "#b7e5d6",
        "#fff9ed",
        "#fff9ed",
      ].map((fill, i) => (
        <rect
          key={i}
          x={14 + 9.65 * i}
          y="22"
          width="8.35"
          height="37"
          rx="1.3"
          fill={fill}
        />
      ))}
      <circle cx="18" cy="52" r="2.95" fill="#ce4b20" />
      <circle cx="37.3" cy="52" r="2.95" fill="#ce4b20" />
      <circle cx="56.6" cy="52" r="2.95" fill="#ce4b20" />
      {[19, 28.65, 47.95, 57.6, 67.25].map((x) => (
        <rect
          key={x}
          x={x}
          y="21"
          width="7.3"
          height="23"
          rx="1.3"
          fill="#084f4d"
        />
      ))}
      <path d="M15 19h64" fill="none" stroke="#52b8a2" strokeWidth="1.4" />
    </g>
  );
}

function ProgressionsIcon() {
  return (
    <>
      {[
        {
          transform: "translate(24 44) rotate(-17)",
          fill: "#214867",
          letter: "M5-8C0-14-6-9-6-2S0 8 5 3",
        },
        {
          transform: "translate(47 32)",
          fill: "#107972",
          letter: "M-5 6v-17H5M-5-3h8",
        },
        {
          transform: "translate(70 43) rotate(16)",
          fill: "#ce4b20",
          letter: "M5-8C1-14-6-10-6-2S1 8 6 4V0H1",
        },
      ].map(({ transform, fill, letter }) => (
        <g key={letter} transform={transform}>
          <rect x="-15" y="-21" width="30" height="44" rx="4" fill="#fbfcf9" />
          <rect x="-14" y="-20" width="28" height="41" rx="3.8" fill={fill} />
          <path d={letter} fill="none" stroke="#fff9ed" strokeWidth="3.3" />
          <path
            className="fine-line"
            d="M-8 13H7"
            fill="none"
            stroke="#fff9ed"
            strokeWidth="1.3"
          />
        </g>
      ))}
    </>
  );
}

function DegreesIcon() {
  return (
    <>
      <g>
        <path
          fill="#b7e5d6"
          d="M12 30C12 3 49-2 60 19c6 11 3 22-6 30C47 56 48 69 34 69c-8 0-13-5-14-13-1-11-8-13-8-26Z"
        />
        <path
          d="M12 32C10 2 50-2 60 20c4 9 2 18-3 24M20 55q2 13 14 13c6 0 10-4 12-9"
          fill="none"
          stroke="#084f4d"
          strokeWidth="5.5"
        />
        <path
          d="M22 30C23 13 46 12 50 28c3 12-13 12-13 24M22 30q12-1 9 11"
          fill="none"
          stroke="#107972"
          strokeWidth="5"
        />
      </g>
      <g>
        <path
          fill="#ce4b20"
          d="M57 24l23-4q5-1 6 5l3 30q.6 6-5 7l-23 4q-5 1-6-5l-3-30q-.6-6 5-7"
        />
        <g transform="translate(70.5 43) rotate(-8)">
          <path
            d="M-6-9L0-14 6-9"
            fill="none"
            stroke="#fff9ed"
            strokeWidth="3.2"
          />
          <path
            d="M6-4H-5l-1 8Q6-1 6 8q0 9-12 5"
            fill="none"
            stroke="#fff9ed"
            strokeWidth="4.3"
          />
        </g>
      </g>
    </>
  );
}

function MelodiesIcon() {
  return (
    <g transform="rotate(-8 47 38)">
      <path
        d="M19 11H73Q78 11 78 16V64Q78 69 73 69H19Q14 69 14 64V16Q14 11 19 11"
        fill="#107972"
      />
      <path
        d="M25 6H68L83 21V58Q83 63 78 63H25Q20 63 20 58V11Q20 6 25 6"
        fill="#fff9ed"
      />
      <path
        d="M25 6H68L83 21V58Q83 63 78 63H25Q20 63 20 58V11Q20 6 25 6Z"
        stroke="#084f4d"
        strokeWidth="3.7"
        fill="none"
      />
      <path d="M66 5V18Q66 23 71 23H84Z" fill="#084f4d" />
      <path d="M69 9V18Q69 20 71 20H80Z" fill="#52b8a2" />
      <path
        className="fine-line"
        d="M26 24.5h51 M26 29.75h51 M26 35h51 M26 40.25h51 M26 45.5h51"
        stroke="#84c3b4"
        strokeWidth="1.3"
        fill="none"
      />
      <g transform="translate(-1.6 -2.5)">
        <path
          d="M35 44C30 36 44 31 45 42C46 51 27 54 28 40C29 32 44 27 39 15C34 18 34 24 36 31L40 52C41 58 34 59 33 55"
          stroke="#084f4d"
          strokeWidth="3.35"
          fill="none"
        />
        <circle cx="33" cy="54" r="2.35" fill="#084f4d" />
      </g>
      <path
        d="M41.5 50.75h10.5"
        stroke="#107972"
        strokeWidth="1.35"
        fill="none"
      />
      <g>
        <ellipse
          cx="46.8"
          cy="50.75"
          rx="4.15"
          ry="3.0295"
          transform="rotate(-23 46.8 50.75)"
          fill="#084f4d"
        />
        <path
          d="M49.8 49.75v-14"
          stroke="#084f4d"
          strokeWidth="2.7"
          fill="none"
        />
      </g>
      <g>
        <ellipse
          cx="56.6"
          cy="45.5"
          rx="4.15"
          ry="3.0295"
          transform="rotate(-23 56.6 45.5)"
          fill="#084f4d"
        />
        <path
          d="M59.6 44.5v-14"
          stroke="#084f4d"
          strokeWidth="2.7"
          fill="none"
        />
      </g>
      <g>
        <ellipse
          cx="66.4"
          cy="40.25"
          rx="4.15"
          ry="3.0295"
          transform="rotate(-23 66.4 40.25)"
          fill="#c3481e"
        />
        <path
          d="M69.4 39.25v-14"
          stroke="#c3481e"
          strokeWidth="2.7"
          fill="none"
        />
      </g>
      <g>
        <ellipse
          cx="76.2"
          cy="45.5"
          rx="4.15"
          ry="3.0295"
          transform="rotate(-23 76.2 45.5)"
          fill="#084f4d"
        />
        <path
          d="M79.2 44.5v-14"
          stroke="#084f4d"
          strokeWidth="2.7"
          fill="none"
        />
      </g>
    </g>
  );
}

function MemoryIcon() {
  return (
    <>
      <path
        fill="#6a519a"
        d="M34 67v-9h-8q-5 0-5-5v-8l-5-1q-2.5-.6-1-3.5L21 30C22 17 31 8 45 8c14 0 25 10 25 24 0 8-3 13-8 19-4 5-4 8-3 16Z"
      />
      <path fill="#b1a0d4" d="M34 58q5 0 10-4l-10 8Z" />
      <g transform="rotate(8 42 39)">
        <g transform="translate(41 40) scale(0.86)">
          <ellipse transform="rotate(-23)" rx="9" ry="6.3" fill="#fff9ed" />
          <path fill="#fff9ed" d="M5 0v-30h4q0 3 6 8 5 4 3 11-2-5-9-7V0Z" />
        </g>
      </g>
      <path
        d="M71 15q13 14 4 32"
        fill="none"
        stroke="#674790"
        strokeWidth="4.2"
      />
      <path
        d="M80 9q13 15 7 32"
        fill="none"
        stroke="#ef7846"
        strokeWidth="3.1"
      />
    </>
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
      viewBox="0 0 94 76"
      aria-hidden="true"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <Icon />
    </svg>
  );
}
