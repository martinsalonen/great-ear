import { useRef, type MouseEventHandler, type ReactNode } from "react";
import { useScrollRoomForBar } from "./barRoom";
import { ExerciseIcon, type Exercise } from "./ExerciseIcons";
import { PlayIcon } from "./PlayIcon";

/** The mode is also in the settings or course, so it can fold away on a narrow phone. */
export function ExerciseHeading({
  exercise,
  mode,
  children,
}: {
  exercise: Exercise;
  mode: string;
  children: string;
}) {
  return (
    <div className="exercise-heading">
      <h2 id={`${exercise}-heading`}>
        <ExerciseIcon exercise={exercise} />
        {children}
      </h2>
      <span className="exercise-mode">
        <svg viewBox="0 0 20 18" aria-hidden="true">
          <path d="M2 6v6M6 3v12M10 6v6M14 1v16M18 5v8" />
        </svg>
        <span>{mode}</span>
      </span>
    </div>
  );
}

/** A single-choice answer becomes a listening button once the learner answers. */
export function AnswerTile<T extends string | number>({
  value,
  result,
  shortcut,
  symbol,
  showPlayIcon = true,
  keepFocus = false,
  playDescription = "Play again",
  disabled,
  sounding,
  example,
  onPick,
  children,
}: {
  value: T;
  result: { asked: T; chosen: T } | null;
  shortcut: string;
  symbol?: string;
  showPlayIcon?: boolean;
  keepFocus?: boolean;
  playDescription?: string;
  disabled: boolean;
  sounding?: boolean;
  example?: boolean;
  onPick: (value: T) => void;
  children: ReactNode;
}) {
  const picked = result?.chosen === value;
  const right = result?.asked === value;
  const listen = showPlayIcon && (result !== null || example !== undefined);
  const className = [
    listen ? "listen-choice" : null,
    "answer",
    right ? "right" : picked ? "picked" : null,
    result && sounding ? "sounding" : null,
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <button
      type="button"
      className={className}
      disabled={disabled && !keepFocus}
      aria-disabled={keepFocus ? disabled : undefined}
      tabIndex={keepFocus && disabled ? -1 : undefined}
      onClick={() => {
        if (!disabled) onPick(value);
      }}
      aria-pressed={example ?? picked}
      aria-keyshortcuts={shortcut}
      aria-description={
        listen
          ? right
            ? picked
              ? `${playDescription}. Correct, your answer.`
              : `${playDescription}. Correct answer.`
            : picked
              ? `${playDescription}. Your answer, incorrect.`
              : playDescription
          : undefined
      }
      data-symbol={symbol}
    >
      {listen && <PlayIcon />}

      <span className="answer-label" data-key={shortcut}>
        {children}
      </span>
      {(right || picked) && (
        <span className="mark" aria-hidden="true">
          {" "}
          {right ? "✓" : "✗"}
        </span>
      )}
    </button>
  );
}

/** Keep focused answers above the listening tools, including when a piano appears. */
export function ActionBar({
  keyboard,
  children,
}: {
  keyboard?: boolean;
  children: ReactNode;
}) {
  const bar = useRef<HTMLDivElement>(null);
  useScrollRoomForBar(bar);
  return (
    <div
      className={keyboard ? "action-bar keyboard-bar" : "action-bar"}
      ref={bar}
    >
      {children}
    </div>
  );
}

export function CompareButton({
  onClick,
  sounding,
}: {
  onClick: () => void;
  sounding?: boolean;
}) {
  return (
    <button
      type="button"
      className="compare"
      data-key="C"
      data-sound={sounding}
      aria-keyshortcuts="C"
      title="Compare (C)"
      onClick={onClick}
    >
      <PlayIcon />
      Compare
    </button>
  );
}

/** Keep the same button focused from Play to Replay, and to Next when it
 * replaces Replay. Exercises that show both need distinct keys. */
export function QuestionActions({
  children,
  heard,
  disabled,
  onPlay,
  onCompare,
  onNext,
  playLabel = "Play",
  replayLabel = "Replay",
  nextLabel = "Next",
}: {
  children?: ReactNode;
  heard: boolean;
  disabled?: boolean;
  onPlay?: MouseEventHandler<HTMLButtonElement>;
  onCompare?: () => void;
  onNext?: MouseEventHandler<HTMLButtonElement>;
  playLabel?: string;
  replayLabel?: string;
  nextLabel?: string;
}) {
  return (
    <div className="controls action-row">
      {onPlay && (
        <button
          key="play"
          type="button"
          className={heard ? "tonal" : "filled"}
          disabled={disabled}
          onClick={onPlay}
          data-key="A"
          aria-keyshortcuts="A"
        >
          {heard ? replayLabel : playLabel}
        </button>
      )}
      {children}
      {onCompare && <CompareButton onClick={onCompare} />}
      {onNext && (
        <button
          key={onPlay ? "next" : "play"}
          type="button"
          className="filled next"
          onClick={onNext}
          data-key="Space"
          aria-keyshortcuts="Space Enter"
        >
          {nextLabel}
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="M2.5 10H17m-6-6 6 6-6 6" />
          </svg>
        </button>
      )}
    </div>
  );
}
