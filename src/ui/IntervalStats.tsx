import { useRef, useState, type CSSProperties } from "react";
import { flushSync } from "react-dom";
import {
  ALL_INTERVALS,
  SCALE_INTERVALS,
  WAYS,
  type Sound,
  type Way,
} from "../core/intervals";
import {
  askedIntervals,
  totals,
  type IntervalTally,
  type QuizState,
} from "../core/quiz";
import { accuracy } from "../core/stats";
import { PanelIcon, Segments } from "./IntervalSettings";

const SOUNDS: { value: Sound; label: string }[] = [
  { value: "melodic", label: "Melodic" },
  { value: "harmonic", label: "Harmonic" },
];

const WAY_INFO = {
  ascending: { label: "Ascending", mark: "↗", tone: "up", color: "--sea" },
  descending: { label: "Descending", mark: "↘", tone: "down", color: "--red" },
  harmonic: {
    label: "Harmonic",
    mark: <PanelIcon name="harmonic" size={16} />,
    tone: "up",
    color: "--sea",
  },
} as const;

const percent = ({ answered, correct }: IntervalTally) =>
  accuracy(correct, answered);

/** One way's bar: its length is the accuracy, its thickness the attempts. */
function Bar({
  way,
  tally,
  most,
}: {
  way: Way;
  tally: IntervalTally;
  most: number;
}) {
  const { label, mark, color } = WAY_INFO[way];
  const { answered, correct } = tally;
  const style = {
    "--color": `var(${color})`,
    "--pct": `${percent(tally)}%`,
    "--thick": `${4 + Math.round((answered / Math.max(1, most)) * 12)}px`,
  } as CSSProperties;
  return (
    <div className="barline" style={style}>
      <em role="img" aria-label={label}>
        {mark}
      </em>
      <div aria-hidden="true">
        <i />
      </div>
      {answered ? (
        <span>
          <span aria-hidden="true">
            {correct}/{answered} · {percent(tally)}%
          </span>
          <span className="visually-hidden">
            {correct} of {answered} correct, {percent(tally)}%
          </span>
        </span>
      ) : (
        <span>Not played</span>
      )}
    </div>
  );
}

/** The interval stats, inside the panel's dialog. */
export function IntervalStats({
  quiz,
  onReset,
  onClose,
}: {
  quiz: QuizState;
  onReset: () => void;
  onClose: () => void;
}) {
  const [shown, setShown] = useState<Sound>(quiz.sound);
  const [confirming, setConfirming] = useState(false);
  const resetButton = useRef<HTMLButtonElement>(null);
  const emptyHeading = useRef<HTMLHeadingElement>(null);

  const { tally, scale } = quiz;
  const all = totals(tally);
  const ways = WAYS.filter(
    (way) => (way === "harmonic") === (shown === "harmonic"),
  );
  // The current group's intervals, those chosen besides, such as a 9th, and
  // any other answered earlier.
  const asked = askedIntervals(scale, quiz.chosen, quiz.sound);
  const rows = ALL_INTERVALS.filter(
    (interval) =>
      SCALE_INTERVALS[scale].includes(interval) ||
      (shown === quiz.sound && asked.includes(interval)) ||
      ways.some((way) => tally[way][interval.name].answered),
  );
  const tallies = rows.flatMap(({ name }) =>
    ways.map((way) => tally[way][name]),
  );
  const sum = tallies.reduce(
    (total, { answered, correct }) => ({
      answered: total.answered + answered,
      correct: total.correct + correct,
    }),
    { answered: 0, correct: 0 },
  );
  const most = Math.max(...tallies.map(({ answered }) => answered));

  function cancel() {
    flushSync(() => setConfirming(false));
    resetButton.current?.focus();
  }

  function reset() {
    flushSync(() => {
      setConfirming(false);
      onReset();
    });
    emptyHeading.current?.focus();
  }

  return (
    <>
      <div className="scroll">
        {all.answered > 0 && (
          <div role="group" aria-label="Show results for">
            <Segments options={SOUNDS} value={shown} onChange={setShown} />
          </div>
        )}

        {sum.answered > 0 ? (
          <>
            <div className="summary">
              <span className="grand">{percent(sum)}%</span>
              <div>
                <b>
                  {sum.correct} of {sum.answered} correct
                </b>
                <p className="note">
                  {shown === "melodic"
                    ? "Melodic, ascending and descending"
                    : "Harmonic, both notes together"}
                </p>
              </div>
            </div>
            <div className="legend">
              {ways.map((way) => (
                <b key={way} className={WAY_INFO[way].tone}>
                  <span aria-hidden="true">{WAY_INFO[way].mark}</span>
                  {WAY_INFO[way].label}
                </b>
              ))}
              <small>
                Longer means more accurate · Thicker means more attempts
              </small>
            </div>
            <ul className="ribbon-bars" role="list">
              {rows.map(({ name, label }) => (
                <li key={name} className="pairbars">
                  <strong>{label}</strong>
                  <div>
                    {ways.map((way) => (
                      <Bar
                        key={way}
                        way={way}
                        tally={tally[way][name]}
                        most={most}
                      />
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <div className="emptystate">
            <h3 ref={emptyHeading} tabIndex={-1}>
              {all.answered > 0 ? `No ${shown} answers yet` : "No answers yet"}
            </h3>
            <p className="note">
              Answer a few questions and your accuracy for each interval will
              show up here.
            </p>
          </div>
        )}

        <div className="statfoot">
          <p className="note">
            All-time total, melodic and harmonic:{" "}
            <span data-testid="totals">
              {all.answered} answered, {all.correct} correct ({percent(all)}%)
            </span>
          </p>
          {all.answered > 0 &&
            (confirming ? (
              <div className="warn" role="group" aria-label="Reset stats">
                <b>Reset all your stats on this device?</b>
                <p className="note">
                  This can’t be undone. Your place in the course is kept.
                </p>
                <div className="align">
                  <button type="button" autoFocus onClick={cancel}>
                    Cancel
                  </button>
                  <button type="button" className="delete" onClick={reset}>
                    Reset
                  </button>
                </div>
              </div>
            ) : (
              <button
                ref={resetButton}
                type="button"
                className="reset"
                onClick={() => setConfirming(true)}
              >
                Reset stats
              </button>
            ))}
        </div>
      </div>

      <div className="bottom">
        <button type="button" className="primary" onClick={onClose}>
          Done
          <PanelIcon name="tick" />
        </button>
      </div>
    </>
  );
}
