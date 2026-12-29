import type { Page } from "@playwright/test";
import { expect, test } from "./clock";

/** Pretends the page runs on `environment`, as /release.json says there. */
async function runOn(page: Page, environment: string) {
  await page.route("**/release.json", (route) =>
    route.fulfill({ json: { release: "sha-62a27f9", environment } }),
  );
}

test("staging gets its own name and amber icon, to install apart", async ({
  page,
  request,
}) => {
  await runOn(page, "staging");
  await page.goto("/");
  await expect(page).toHaveTitle("Staging · Great Ear");
  const head = page.locator("head");
  await expect(head.locator('link[rel="manifest"]')).toHaveAttribute(
    "href",
    "/manifest-staging.json",
  );
  await expect(head.locator('link[rel="apple-touch-icon"]')).toHaveAttribute(
    "href",
    "/apple-touch-icon-staging.png",
  );
  await expect(
    head.locator('meta[name="apple-mobile-web-app-title"]'),
  ).toHaveAttribute("content", "GE Staging");
  // The header says so too, next to the name (#8).
  await expect(
    page.locator("header").getByText("Staging", { exact: true }),
  ).toBeVisible();

  // Every page keeps the prefix.
  await page.getByRole("link", { name: /^Intervals/ }).click();
  await expect(page).toHaveTitle("Staging · Intervals · Great Ear");

  // The staging manifest and its icons are there.
  const manifest = (await (
    await request.get("/manifest-staging.json")
  ).json()) as { short_name: string; icons: { src: string }[] };
  expect(manifest.short_name).toBe("GE Staging");
  for (const src of [
    ...manifest.icons.map((icon) => icon.src),
    "/apple-touch-icon-staging.png",
  ]) {
    expect((await request.get(src)).ok(), src).toBe(true);
  }
});

test("the page itself names no manifest, so Safari's first is the right one", async ({
  request,
}) => {
  // Safari keeps the name from the first manifest it loads, so a link in
  // index.html would install staging as "Great Ear" (src/ui/branding.ts).
  const html = await (await request.get("/")).text();
  expect(html).not.toContain('rel="manifest"');
});

test("production keeps the usual name and icon", async ({ page }) => {
  await runOn(page, "production");
  await page.goto("/");
  await expect(page.getByText(/Staging/)).toHaveCount(0);
  await expect(page).toHaveTitle("Great Ear");
  await expect(page.locator('head link[rel="manifest"]')).toHaveAttribute(
    "href",
    "/manifest.json",
  );
});
