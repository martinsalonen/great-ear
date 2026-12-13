import { ROUTE_HASHES } from "./route";
import { useOfflineStatus } from "./useOfflineStatus";

/**
 * In the start page's footer, next to the version: that the app is ready to
 * use offline, or that there's an update. The About page has the details.
 * While there's nothing to say it's empty but keeps its room, so the links
 * after it don't move when it appears.
 *
 * Not a live region: it would be read out at almost every opening.
 */
export function OfflineNote() {
  const status = useOfflineStatus();
  const ready = status === "ready";
  const update = status === "update" || status === "replace";
  return (
    <li className="offline-note" aria-hidden={!ready && !update}>
      {ready ? (
        <a href={ROUTE_HASHES.about}>
          <span aria-hidden="true">✓ </span>Ready to use offline
        </a>
      ) : update ? (
        <a href={ROUTE_HASHES.about}>Update available</a>
      ) : null}
    </li>
  );
}
