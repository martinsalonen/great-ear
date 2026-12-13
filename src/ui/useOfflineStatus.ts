import { useEffect, useSyncExternalStore } from "react";
import {
  type OfflineStatus,
  offlineStatus,
  onOfflineChange,
  refreshOffline,
} from "../offline/offline";

/**
 * Whether the app can be used offline, checked again when the page that says
 * so opens: the browser may have deleted saved files since the last check.
 */
export function useOfflineStatus(): OfflineStatus {
  useEffect(() => void refreshOffline().catch(() => undefined), []);
  return useSyncExternalStore(onOfflineChange, offlineStatus);
}
