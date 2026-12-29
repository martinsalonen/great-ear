import { expect, test } from "./clock";

test("app loads and shows the title", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("Great Ear");
  await expect(page.getByRole("heading", { name: "Great Ear" })).toBeVisible();
});
