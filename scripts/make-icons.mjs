#!/usr/bin/env node
// Renders public/icon.svg into the PNG icons the web app manifest and iOS
// use, with Playwright's Chromium (already a dev dependency). Run it after
// changing the SVG, and commit the PNGs: node scripts/make-icons.mjs
import { readFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const svg = readFileSync("public/icon.svg", "utf8");
const sizes = [
  ["public/icon-192.png", 192],
  ["public/icon-512.png", 512],
  // iOS's Home Screen icon. iOS rounds the corners itself.
  ["public/apple-touch-icon.png", 180],
];

const browser = await chromium.launch();
for (const [path, size] of sizes) {
  const page = await browser.newPage({
    viewport: { width: size, height: size },
  });
  await page.setContent(
    `<style>html,body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`,
  );
  await page.screenshot({ path, omitBackground: false });
  await page.close();
  console.log(`wrote ${path} (${size}×${size})`);
}
await browser.close();
