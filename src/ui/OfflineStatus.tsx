import { useEffect, useSyncExternalStore } from "react";
import {
  offlineStatus,
  onOfflineChange,
  refreshOffline,
} from "../offline/offline";

/**
 * Whether the app can be used without a connection, on the About page: what
 * a learner checks before a flight. Not there while offline use is switched
 * off (src/offline/switch.ts).
 */
export function OfflineStatus() {
  const status = useSyncExternalStore(onOfflineChange, offlineStatus);
  // The browser may have deleted the saved files since the app opened.
  useEffect(() => void refreshOffline().catch(() => undefined), []);
  return (
    <>
      <h3>Offline use</h3>
      <p role="status">
        {status === "saving" ? (
          <>
            <strong>Not ready to use offline yet.</strong> Keep Great Ear open
            while you're online, and it saves itself on this device. If this
            doesn't change within a few minutes, the browser may not allow it,
            for example in private browsing.
          </>
        ) : status === "replace" ? (
          <>
            <strong>Not ready to use offline yet.</strong> An update is ready.
            Close all copies of Great Ear and open it again to use it, also
            offline.
          </>
        ) : status === "removed" ? (
          <>
            <strong>Offline use has been switched off for now.</strong> Open
            Great Ear again while you're online to get the current version.
          </>
        ) : (
          <>
            <strong>Ready to use offline.</strong> Great Ear is saved on this
            device, piano included, so you can practise without an internet
            connection.
            {status === "update" &&
              " An update is ready. Close all copies of Great Ear and open it again to use it."}
          </>
        )}
      </p>
    </>
  );
}
