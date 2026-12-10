import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

// The built app carries its licence notices (#14), word for word. The server
// answers unknown paths with the app itself, so the text is compared, not
// only the status.
for (const [source, path] of [
  ["LICENSE", "/LICENSE.txt"],
  ["THIRD-PARTY-NOTICES.md", "/THIRD-PARTY-NOTICES.txt"],
] as const) {
  test(`serves ${source} as ${path}`, async ({ request }) => {
    const response = await request.get(path);
    expect(response.status()).toBe(200);
    expect(await response.text()).toBe(readFileSync(source, "utf8"));
  });
}
