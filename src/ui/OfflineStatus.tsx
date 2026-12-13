import { useOfflineStatus } from "./useOfflineStatus";

/** How to get an update: without the button, it waits until no copy of the
    app is open. */
const HOW_TO_UPDATE =
  "To use it, tap Update at the top of the start page. If the button isn't there, close every browser tab and window that has Great Ear open, then open it again. If you installed it on a phone or tablet, swipe it away in the app switcher: going to the Home Screen doesn't close it.";

/**
 * Whether the app can be used without a connection, on the About page: what
 * a learner checks before a flight. Not there if offline use is switched off
 * (src/offline/switch.ts).
 */
export function OfflineStatus() {
  const status = useOfflineStatus();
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
            <strong>Not ready to use offline yet.</strong> An update is ready.{" "}
            {HOW_TO_UPDATE} It works offline too.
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
            {status === "ready" && " The bottom of the start page says so too."}
            {status === "update" && ` An update is ready. ${HOW_TO_UPDATE}`}
          </>
        )}
      </p>
    </>
  );
}
