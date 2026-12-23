import { expect, openUntilReady, test } from "./site";

test("Musical memory opens and plays from the offline copy", async ({
  page,
  site,
  context,
}) => {
  await openUntilReady(page);
  await page.close();
  site.goOffline();
  const exercise = await context.newPage();
  await exercise.goto("/musical-memory");
  await exercise.reload();
  await exercise.getByRole("button", { name: "Play", exact: true }).click();
  const third = exercise.getByRole("button", { name: "Note 3" });
  await expect(third).toBeEnabled({ timeout: 12000 });
  await third.click();
  await expect(exercise.getByText(/Note 3 was higher/)).toBeVisible();
});
