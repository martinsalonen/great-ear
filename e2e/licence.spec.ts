import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

// The built app carries its licence notices, word for word. The server
// answers unknown paths with the app itself, so the text is compared, not
// only the status.
for (const [source, path] of [
  ["LICENSE", "/LICENSE.txt"],
  ["THIRD-PARTY-NOTICES.md", "/THIRD-PARTY-NOTICES.txt"],
  ["TRADEMARKS.md", "/TRADEMARKS.txt"],
] as const) {
  test(`serves ${source} as ${path}`, async ({ request }) => {
    const response = await request.get(path);
    expect(response.status()).toBe(200);
    expect(await response.text()).toBe(readFileSync(source, "utf8"));
  });
}

// Vite writes this list from the bundle (vite.config.ts), one "## name -
// version (licence)" section per library. A library whose package leaves out
// the licence text needs its notice in THIRD-PARTY-NOTICES.md.
test("gives the notice of every bundled library", async ({ request }) => {
  const response = await request.get("/THIRD-PARTY-LIBRARIES.txt");
  expect(response.status()).toBe(200);
  const sections = (await response.text()).split(/^## /m).slice(1);
  const names = sections.map((section) => section.split(" - ")[0]);
  expect(names).toEqual(expect.arrayContaining(["react", "react-dom", "tone"]));
  // Tonal ships as many @tonaljs/* packages. Since 6.19 it marks itself free
  // of side effects, so only the packages the app uses are bundled and listed,
  // not the "tonal" package that re-exports them.
  expect(names.some((name) => name?.startsWith("@tonaljs/"))).toBe(true);

  const notices = readFileSync("THIRD-PARTY-NOTICES.md", "utf8");
  const missing = sections
    .filter((section) => !/copyright/i.test(section))
    .map((section) => section.split(" - ")[0])
    .filter((name) => !notices.includes(`\`${name}\``));
  expect(missing).toEqual([]);
});
