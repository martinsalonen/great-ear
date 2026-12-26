import {
  useLayoutEffect,
  useRef,
  type ReactNode,
  type MouseEvent,
} from "react";
import "./IntervalPanels.css";

const titles = {
  settings: "Practice settings",
  stats: "Your stats",
  course: "Your course",
};
export type Panel = keyof typeof titles;

export function IntervalDialog({
  exercise = "Intervals",
  panel,
  onClose,
  children,
}: {
  exercise?: string;
  panel: Panel;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const backdrop = useRef(false);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector("h2")?.focus();
    return () => dialog.close();
  }, []);
  function outside(event: MouseEvent<HTMLDialogElement>) {
    if (event.target !== event.currentTarget) return false;
    const rect = event.currentTarget.getBoundingClientRect();
    return (
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    );
  }
  return (
    <dialog
      ref={ref}
      id="sheet"
      aria-labelledby="sheet-heading"
      onCancel={onClose}
      onPointerDown={(event) => {
        backdrop.current = outside(event);
      }}
      onClick={(event) => {
        if (backdrop.current && outside(event)) onClose();
      }}
    >
      <div className="top">
        <div>
          <div className="kicker">
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <path d="M2 12c3-9 7-9 10 0s7 9 10 0M2 12c3 9 7 9 10 0s7-9 10 0" />
            </svg>{" "}
            {exercise}
          </div>
          <h2 id="sheet-heading" tabIndex={-1}>
            {titles[panel]}
          </h2>
        </div>
        <button
          type="button"
          className="close"
          aria-label="Close"
          onClick={onClose}
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <path d="M6 6l12 12M6 18 18 6" />
          </svg>
        </button>
      </div>
      {children}
    </dialog>
  );
}
