import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./ui/App";
import { clearOffline, finishingUpdate, startOffline } from "./offline/offline";
import { listenForInstall } from "./ui/install";
import { moveOldKeys } from "./ui/storage";

// Before anything reads the saves: they used to be stored under another name.
moveOldKeys();

// Before rendering: the browser may offer to install as soon as it loads.
listenForInstall();
if (__OFFLINE__) startOffline();
else void clearOffline().catch(() => undefined);

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root element");

createRoot(root).render(
  <StrictMode>
    {__OFFLINE__ && finishingUpdate() ? (
      <p role="status">Updating Great Ear</p>
    ) : (
      <App />
    )}
  </StrictMode>,
);
