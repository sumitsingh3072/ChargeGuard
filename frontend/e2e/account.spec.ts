import { expect, type Page, test } from "@playwright/test";
import { approve, openCase } from "./helpers";

const email = "asha@example.com";

/** Reads the code the stand-in would have emailed. */
async function readCode(page: Page) {
  const answer = await page.request.get("/api/stand-in/code", { params: { email } });
  return (await answer.json()).code as string;
}

test("a new owner signs up, connects Razorpay and answers a real dispute", async ({ page }) => {
  // The longest test. GitHub’s machines run it about three times slower than a laptop.
  test.setTimeout(300_000);

  await page.goto("/signup");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("Enter your name")).toBeVisible();
  await page.getByLabel("Your name").fill("Asha");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("first-password");
  await page.getByRole("button", { name: "Create account" }).click();

  const code = page.getByLabel("Code from the email");
  await code.fill("000000");
  await page.getByRole("button", { name: "Confirm email" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
  await code.fill(await readCode(page));
  await page.getByRole("button", { name: "Confirm email" }).click();

  await test.step("set up", async () => {
    await expect(page.getByRole("heading", { name: "Where do you take payments?" })).toBeVisible();
    await page.getByRole("button", { name: /^Razorpay/ }).click();
    await page.getByLabel("Key ID").fill("rzp_test_12345678");
    await page.getByLabel("Key secret").fill("wrong-secret-1234");
    await page.getByRole("button", { name: "Connect Razorpay" }).click();
    await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
    await page.getByLabel("Key secret").fill("good-secret-1234");
    await page.getByRole("button", { name: "Connect Razorpay" }).click();
    await page.getByRole("button", { name: "Continue" }).click();

    await page.getByRole("button", { name: /^Spreadsheet/ }).click();
    await page.getByRole("button", { name: "Use a sample file" }).click();
    await expect(page.getByText("9 orders found")).toBeVisible();
    await page.getByRole("button", { name: "Use this file" }).click();
    await page.getByRole("button", { name: "Continue" }).click();

    await page.getByLabel("Shipping").fill("We ship within two days and share a tracking number.");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("button", { name: "Send a test alert" }).click();
    await expect(page.getByText("Alerts will look like this")).toBeVisible();
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("button", { name: "Open my disputes" }).click({ timeout: 30_000 });
  });

  await test.step("answer the dispute", async () => {
    await openCase(page, "Ananya Rao");
    await expect(page.getByRole("textbox", { name: "Your reply" })).toHaveValue(/The attached proof shows each step/, { timeout: 30_000 });
    await approve(page);
    await expect(page.getByText("Reply delivered to Razorpay")).toBeVisible({ timeout: 30_000 });
  });

  await test.step("connect PayPal later", async () => {
    await page.goto("/connections");
    await page.getByRole("listitem").filter({ hasText: "PayPal" }).getByRole("button", { name: "Connect" }).click();
    const form = page.getByRole("dialog");
    await form.getByLabel("Client ID").fill("test-client-id-12345678901234567890");
    await form.getByLabel(/secret/i).fill("test-client-secret-12345678901234567890");
    await form.getByRole("button", { name: "Connect PayPal" }).click();
    await expect(page.getByText("PayPal connected")).toBeVisible();
    await page.goto("/dashboard");
    await expect(page.getByRole("region", { name: "Disputes" }).getByRole("button", { name: "Marcus Webb" })).toBeVisible({ timeout: 30_000 });
  });

  await test.step("reset the password", async () => {
    await page.goto("/settings");
    await page.getByRole("main").getByRole("button", { name: "Log out" }).click();
    await expect(page).toHaveURL(/\/(login)?$/);
    await page.goto("/reset");
    await page.getByLabel("Email").fill(email);
    await page.getByRole("button", { name: "Send the code" }).click();
    await page.getByLabel("Code from the email").fill(await readCode(page));
    await page.getByLabel("New password").fill("second-password");
    await page.getByRole("button", { name: "Save password" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  await test.step("only the new password works", async () => {
    await page.context().clearCookies();
    await page.goto("/login");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill("first-password");
    await page.getByRole("button", { name: "Log in" }).click();
    await expect(page.getByText("That email and password don’t match.")).toBeVisible();
    await page.getByLabel("Password").fill("second-password");
    await page.getByRole("button", { name: "Log in" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
  });
});
