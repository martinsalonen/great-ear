import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  checkOnlyCopy,
  onlyCopy,
  onOfflineChange,
  updateNow,
} from "../offline/offline";
import { useOfflineStatus } from "./useOfflineStatus";

/** Makes everything in the app unusable, except `part`; returns the undo. */
function freezeAllBut(part: HTMLElement): () => void {
  const frozen: HTMLElement[] = [];
  for (
    let kept = part;
    kept.parentElement && kept.id !== "root";
    kept = kept.parentElement
  ) {
    for (const other of kept.parentElement.children) {
      if (other === kept || !(other instanceof HTMLElement)) continue;
      other.inert = true;
      frozen.push(other);
    }
  }
  return () => {
    for (const element of frozen) element.inert = false;
  };
}

/**
 * In the start page's header: changes to a new version at once. Only there, so
 * it never interrupts a question, and only while no other copy of the app is
 * open, as that one could lose its sounds. The footer says that there's an
 * update too (OfflineNote.tsx).
 *
 * `onUpdating` hears when an update starts, and when it has failed: the app
 * stays on this page meanwhile.
 *
 * Nothing moves when it appears: see .update in App.css.
 */
export function UpdateButton({
  onUpdating,
}: {
  onUpdating: (updating: boolean) => void;
}) {
  const status = useOfflineStatus();
  const alone = useSyncExternalStore(onOfflineChange, onlyCopy);
  const [state, setState] = useState<"idle" | "updating" | "failed">("idle");
  const part = useRef<HTMLDivElement>(null);
  const message = useRef<HTMLParagraphElement>(null);
  const waiting = status === "update" || status === "replace";
  const updating = state === "updating";

  // Other copies are opened and closed, and one that's just been closed or
  // loaded again can still count for a moment, so one look isn't enough.
  useEffect(() => {
    if (!waiting) return;
    const look = () => void checkOnlyCopy().catch(() => undefined);
    look();
    const timer = setInterval(look, 1000);
    return () => clearInterval(timer);
  }, [waiting]);

  // The page is about to load again, so nothing can be started meanwhile: that
  // would interrupt a question. This part stays, to say what's going on.
  useEffect(() => {
    if (updating && part.current) return freezeAllBut(part.current);
  }, [updating]);

  // The button may be gone now, and the keyboard's place with it.
  useEffect(() => {
    if (state === "failed") message.current?.focus();
  }, [state]);

  async function update() {
    if (updating) return;
    setState("updating");
    onUpdating(true);
    try {
      // If it works, the page loads again and this never goes on. It can't
      // take forever: nothing else can be used meanwhile.
      await Promise.race([
        updateNow(),
        new Promise((resolve) => setTimeout(resolve, 20000)),
      ]);
    } catch {
      // It didn't work. The new version waits as usual.
    } finally {
      setState("failed");
      onUpdating(false);
    }
  }

  return (
    <div ref={part} className={`update ${state}`}>
      {((waiting && alone) || updating) && (
        // Not `disabled` while updating: that would lose the keyboard's place.
        <button
          type="button"
          className="tonal"
          aria-disabled={updating}
          onClick={() => void update()}
        >
          {updating ? (
            "Updating…"
          ) : (
            <>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M20 12a8 8 0 1 1-2.6-5.9M20 3v5h-5" />
              </svg>
              Update
            </>
          )}
        </button>
      )}
      {/* Always there: screen readers read out changes in it. */}
      <p ref={message} role="status" tabIndex={-1}>
        {updating
          ? "Updating Great Ear"
          : state === "failed" && waiting
            ? "Couldn't update now. Close Great Ear completely and open it again."
            : ""}
      </p>
    </div>
  );
}
