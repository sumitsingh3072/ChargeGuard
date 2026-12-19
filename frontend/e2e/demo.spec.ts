import { expect, test } from "@playwright/test";
import { approve, openCase, openDemo } from "./helpers";

test.beforeEach(({ page }) => openDemo(page));

test("edits a reply, takes it back, then sends it", async ({ page }) => {
  await page.getByRole("button", { name: "Review reply" }).click();
  const reply = page.getByRole("textbox", { name: "Your reply" });
  await reply.fill("The courier has a photo and a signature for this parcel.");
  await approve(page);
  await page.getByRole("button", { name: "Undo" }).click();

  // The case is back, with the words that were typed.
  await openCase(page, "Ananya Rao");
  await expect(reply).toHaveValue("The courier has a photo and a signature for this parcel.");
  await page.getByRole("button", { name: "See what the bank gets" }).click();
  await expect(page.getByRole("dialog")).toContainText("The courier has a photo and a signature for this parcel.");
  await page.keyboard.press("Escape");

  await approve(page);
  await expect(page.getByText("Reply delivered to Razorpay")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("textbox", { name: "Reply" })).not.toBeEditable();
});

test("slides to approve", async ({ page }) => {
  await page.getByRole("button", { name: "Review reply" }).click();
  const slider = page.getByRole("button", { name: /Press Enter to confirm/ });
  // Waits until the panel has stopped moving.
  await slider.hover();
  const box = (await slider.boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width / 2, y);
  await page.mouse.down();
  // Letting go early sends nothing.
  await page.mouse.move(box.x + 100, y, { steps: 10 });
  await page.waitForTimeout(200);
  expect((await slider.boundingBox())!.x).toBeGreaterThan(box.x + 40);
  await page.mouse.up();
  await expect.poll(async () => Math.round((await slider.boundingBox())!.x - box.x)).toBe(0);
  await expect(page.getByRole("button", { name: "Undo" })).toHaveCount(0);
  await page.mouse.move(box.x + box.width / 2, y);
  await page.mouse.down();
  await page.mouse.move(box.x + 800, y, { steps: 20 });
  await page.mouse.up();
  await expect(page.getByRole("button", { name: "Undo" })).toBeVisible();
});

test("makes a file smaller when the gateway would refuse it", async ({ page }) => {
  await openCase(page, "Kabir Sethi");
  await approve(page);
  await page.getByRole("button", { name: "Make the file smaller" }).click();
  await expect(page.getByText(/File is now/)).toBeVisible();
  await approve(page);
  await expect(page.getByRole("button", { name: "Undo" })).toBeVisible();
});

test("picks a reason, and a reply is written for it", async ({ page }) => {
  await openCase(page, "Mei Tanaka");
  await expect(page.getByText("Pick the reason first.")).toBeVisible();
  await page.getByRole("button", { name: /Item not received/ }).click();
  await expect(page.getByRole("textbox", { name: "Your reply" })).not.toHaveValue("");
});

test("adds a missing photo and opens it", async ({ page }) => {
  await openCase(page, "Marcus Webb");
  await page.getByRole("button", { name: "Add Photo of the packed item" }).click();
  await page.getByRole("button", { name: "Use a sample file" }).click();
  await page.getByRole("button", { name: /^Photo of the packed item/ }).click();
  const photo = page.getByRole("dialog").locator("img");
  await expect(photo).toBeVisible();
  // It really loaded, not only its frame.
  await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
});

test("accepts a loss only after a second press", async ({ page }) => {
  await openCase(page, "Elena Fischer");
  await page.getByRole("button", { name: "Accept the loss" }).click();
  await page.getByRole("button", { name: /Give up \$84.*Press again/ }).click();
  await expect(page.getByRole("button", { name: "Undo" })).toBeVisible();
  await expect(page.getByLabel("Decision")).toContainText(/Sending|Lost|With the bank/);
});

test("finds a dispute by order number", async ({ page }) => {
  await page.keyboard.press("Control+k");
  await page.getByPlaceholder("Customer, order or reason").fill("1057");
  await page.getByRole("option", { name: /Rohan Iyer/ }).click();
  await expect(page.getByRole("heading", { name: /I did not make this purchase/ })).toBeVisible();
});

test("keeps changed settings and policies until the demo is reset", async ({ page }) => {
  await page.goto("/policies");
  const policy = page.getByRole("textbox", { name: "Refunds and returns" });
  const before = await policy.inputValue();
  await policy.fill("Returns within 45 days.");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Policy saved")).toBeVisible();

  await page.goto("/settings");
  await page.getByLabel("Store name").fill("Lamp Street");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Details saved")).toBeVisible();
  await page.getByRole("switch", { name: /Three days before/ }).click();
  await page.waitForTimeout(500);
  await page.reload();
  await expect(page.getByLabel("Store name")).toHaveValue("Lamp Street");
  await expect(page.getByRole("switch", { name: /Three days before/ })).not.toBeChecked();

  await page.getByRole("button", { name: "Reset the demo store" }).click();
  await expect(page.getByText("Demo store is back to the start")).toBeVisible();
  await expect(page.getByLabel("Store name")).toHaveValue("Tamarind Home");
  await page.goto("/policies");
  await expect(policy).toHaveValue(before);
});
