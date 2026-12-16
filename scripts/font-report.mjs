// TEMPORARY (#41): which fonts Chromium actually renders the app's text in,
// to compare Playwright's container with the plain runner.
import { chromium } from "@playwright/test";

const stack = `-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, system-ui, sans-serif`;
const samples = {
  regular: "Next round: low octave / Level 8: Chromatic descending",
  bold: "Step 3 adds Half-diminished 7th",
  symbols: "♭3 me · 5 so · ♯4 · ii° · V⁷",
};

const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent(
  `<body style='font-family:${stack}; font-size:16px'>` +
    Object.entries(samples)
      .map(
        ([id, text]) =>
          `<span id="${id}"${id === "bold" ? ' style="font-weight:700"' : ""}>${text}</span><br>`,
      )
      .join("") +
    "</body>",
);
const cdp = await page.context().newCDPSession(page);
await cdp.send("DOM.enable");
await cdp.send("CSS.enable");
const { root } = await cdp.send("DOM.getDocument");
for (const id of Object.keys(samples)) {
  const { nodeId } = await cdp.send("DOM.querySelector", {
    nodeId: root.nodeId,
    selector: `#${id}`,
  });
  const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
  const width = await page
    .locator(`#${id}`)
    .evaluate((e) => e.getBoundingClientRect().width);
  console.log(
    `${id}: ${width.toFixed(2)} px wide, fonts: ${fonts.map((f) => `${f.familyName} (${f.glyphCount})`).join(", ")}`,
  );
}
await browser.close();
