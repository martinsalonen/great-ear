import { useEffect, useState, useSyncExternalStore } from "react";
import {
  checkOnlyCopy,
  onlyCopy,
  onOfflineChange,
  updateNow,
} from "../offline/offline";
import { useOfflineStatus } from "./useOfflineStatus";

/**
 * Changes to a new version at once. Only on the start page, so it never
 * interrupts a question, and only while no other copy of the app is open, as
 * that one could lose its sounds. It takes no room in the page (App.css), so
 * nothing moves when it appears. The footer says that there's an update too
 * (OfflineNote.tsx).
 */
export function UpdateButton() {
  const status = useOfflineStatus();
  const alone = useSyncExternalStore(onOfflineChange, onlyCopy);
  const [updating, setUpdating] = useState(false);
  const waiting = status === "update" || status === "replace";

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
  // would interrupt a question.
  useEffect(() => {
    const app = document.getElementById("root");
    if (!updating || !app) return;
    app.inert = true;
    return () => {
      app.inert = false;
    };
  }, [updating]);

  async function update() {
    setUpdating(true);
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
      setUpdating(false);
    }
  }

  if (!waiting || !alone) return null;
  return (
    <button
      type="button"
      className="filled update-button"
      disabled={updating}
      onClick={() => void update()}
    >
      {updating ? "Updating…" : "Update now"}
    </button>
  );
}
