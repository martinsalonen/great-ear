/*
 * The removal worker: /sw.js when offline use is switched off (switch.ts).
 *
 * A browser that still has the offline service worker (worker.js) fetches
 * this in its place when the app looks for a new version. While it installs,
 * it has the browser forget the service worker. Open pages keep the old one
 * and its saved files until they're closed or loaded again; from then on,
 * everything comes from the network, and the app deletes the saved files
 * (clearOffline in offline.ts). A missing /sw.js wouldn't do: browsers then
 * keep the worker they have.
 *
 * It never takes over from the old worker (skipWaiting). That can happen in
 * the middle of loading a page, which then came up blank: the old worker had
 * answered with its saved page, whose script is no longer on the site.
 */

self.addEventListener("install", () => {
  // Not awaited: the browser unregisters only after installing has finished.
  void self.registration.unregister().then(async () => {
    // Open pages stop saying that they're ready to use offline.
    const pages = await self.clients.matchAll({ includeUncontrolled: true });
    for (const page of pages) page.postMessage({ type: "removed" });
  });
});

// Only if that didn't work: the last page that used the old worker is closed.
self.addEventListener("activate", (event) => {
  event.waitUntil(self.registration.unregister());
});
