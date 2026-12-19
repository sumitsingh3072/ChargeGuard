import { expect, type Page } from "@playwright/test";

/** Opens a new sample store. Each test gets its own. */
export async function openDemo(page: Page) {
  await page.goto("/login");
  await page.getByRole("button", { name: "Open the demo store" }).click();
  await expect(page.getByRole("heading", { name: /due this week/ })).toBeVisible();
}

/** Opens the full page of a dispute from the list. */
export async function openCase(page: Page, customer: string) {
  await page.getByRole("region", { name: "Disputes" }).getByRole("button", { name: customer }).click();
  await page.getByRole("link", { name: "Full case" }).click();
  await expect(page.getByRole("heading", { name: "What happened" })).toBeVisible();
}

/** The slider also works from the keyboard. */
export const approve = (page: Page) => page.getByRole("button", { name: /Press Enter to confirm/ }).press("Enter");
