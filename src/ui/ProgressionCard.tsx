import { NUMERAL_INFO, type Numeral } from "../core/progressions";
import "./ProgressionCard.css";

interface Suit {
  ink: "ocean" | "iris" | "rose" | "fern" | "ember" | "honey" | "slate";
  /** The outline, in a 100 × 100 box. */
  shape: string;
}

const CIRCLE: Suit = {
  ink: "ocean",
  shape: "M50 6a44 44 0 1 1 0 88a44 44 0 1 1 0-88Z",
};
const DIAMOND: Suit = {
  ink: "iris",
  shape:
    "M46 4 Q50 0 54 4 L96 46 Q100 50 96 54 L54 96 Q50 100 46 96 L4 54 Q0 50 4 46Z",
};
const TRIANGLE: Suit = {
  ink: "rose",
  shape: "M37 13 Q50 -8 63 13 L94 71 Q104 91 82 91 H18 Q-4 91 6 71Z",
};
const CLOVER: Suit = {
  ink: "fern",
  shape:
    "M50 3C63 3 73 12 74 25C87 25 97 36 97 50S87 75 74 75C73 88 63 97 50 97S27 88 26 75C13 75 3 64 3 50S13 25 26 25C27 12 37 3 50 3Z",
};
const STAR: Suit = {
  ink: "ember",
  shape: "M50 1L65 30L98 36L74 59L80 93L50 77L20 93L26 59L2 36L35 30Z",
};
const HEXAGON: Suit = {
  ink: "honey",
  shape: "M50 2L92 26V74L50 98L8 74V26Z",
};
const ROSETTE: Suit = {
  ink: "slate",
  shape:
    "M50 2 Q62 2 68 13 Q83 11 89 24 Q96 32 91 44 Q102 54 96 66 Q92 78 79 80 Q76 94 64 96 Q56 98 50 93 Q39 100 28 93 Q22 89 21 80 Q7 78 4 66 Q-2 54 9 44 Q4 32 11 24 Q17 11 32 13 Q38 2 50 2Z",
};

/**
 * The shape and colour go with the scale degree's number, so IV and iv
 * share a suit, as do vi and ♭VI. The quality is in how it's drawn
 * (ProgressionCard.css): open is major, solid minor, a heavy ring
 * diminished.
 */
const SUITS: Record<Numeral, Suit> = {
  I: CIRCLE,
  i: CIRCLE,
  ii: DIAMOND,
  iii: TRIANGLE,
  III: TRIANGLE,
  IV: CLOVER,
  iv: CLOVER,
  V: STAR,
  v: STAR,
  vi: HEXAGON,
  VI: HEXAGON,
  vii: ROSETTE,
  VII: ROSETTE,
};

/** Drawn, as few serif fonts have a ♭ and the fallbacks differ in width. */
function Flat() {
  return (
    <svg className="progression-card-flat" viewBox="0 0 10 25">
      <path
        fillRule="evenodd"
        d="M0 0H2.5V12.4C3.6 11.3 4.8 10.8 6 10.8C8.4 10.8 10 12.5 10 15C10 18.7 6 21.2 0 25ZM2.5 14.8V20.3C5 18.6 6.4 17 6.4 15C6.4 13.7 5.8 13 4.8 13C3.9 13 3.1 13.6 2.5 14.8Z"
      />
    </svg>
  );
}

/**
 * A chord card's artwork. It fills its parent and is hidden from screen
 * readers: the button around it says the chord and takes the taps.
 * `dark` is a card in the progression, `light` one in the hand.
 */
export function ProgressionCard({
  numeral,
  name,
  face,
}: {
  numeral?: Numeral;
  /** The chord's name in the key, "Am", for the corner. */
  name?: string;
  face: "dark" | "light" | "back";
}) {
  if (face === "back" || numeral === undefined) {
    return (
      <span className="progression-card" aria-hidden="true">
        <span className="progression-card-face" data-face="back">
          <span className="progression-card-unknown">?</span>
        </span>
      </span>
    );
  }
  const { ink, shape } = SUITS[numeral];
  const { label, quality } = NUMERAL_INFO[numeral];
  const flat = label.startsWith("♭");
  return (
    <span className="progression-card" aria-hidden="true">
      <span
        className="progression-card-face"
        data-face={face}
        data-ink={ink}
        data-quality={quality}
        data-numeral={numeral}
      >
        {name && <span className="progression-card-name">{name}</span>}
        <svg className="progression-card-seal" viewBox="0 0 100 100">
          <path d={shape} />
          <path d={shape} transform="translate(6 6) scale(0.88)" />
          <path d={shape} transform="translate(12 12) scale(0.76)" />
        </svg>
        <span className="progression-card-numeral">
          {flat && <Flat />}
          {flat ? label.slice(1) : label}
        </span>
        <svg className="progression-card-suit" viewBox="0 0 100 100">
          <path d={shape} />
        </svg>
      </span>
    </span>
  );
}
