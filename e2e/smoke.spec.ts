import { expect, test } from "@playwright/test";

test("app loads and shows the title", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("Ear Trainer");
  await expect(
    page.getByRole("heading", { name: "Ear Trainer" }),
  ).toBeVisible();
});
