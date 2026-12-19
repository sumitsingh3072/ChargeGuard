import { expect, test } from "@playwright/test";
import { openCase, openDemo } from "./helpers";

const open = ["/", "/login", "/signup", "/reset"];
const signedIn = ["/dashboard", "/activity", "/policies", "/connections", "/settings"];

test("sends a signed-out visitor to the login page", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login/);
});

for (const theme of ["light", "dark"] as const) {
  test(`every screen fits and loads without errors, ${theme}`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });

    const check = async (path: string) => {
      await expect(page.locator("h1").first()).toBeVisible();
      await expect(page.getByRole("status").filter({ hasText: "Loading" })).toHaveCount(0);
      await expect(page.locator("html")).toHaveClass(theme === "dark" ? /dark/ : /^(?!.*dark)/);
      const extra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(extra, `${path} scrolls sideways`).toBeLessThanOrEqual(0);
    };
    for (const path of open) {
      await page.goto(path);
      await check(path);
    }

    await openDemo(page);
    const problems: string[] = [];
    page.on("pageerror", (e) => problems.push(e.message));
    page.on("console", (m) => m.type() === "error" && problems.push(`${page.url()} ${m.text()}`));
    for (const path of signedIn) {
      await page.goto(path);
      await check(path);
    }
    await page.goto("/dashboard");
    await openCase(page, "Marcus Webb");
    await check("a dispute");
    expect(problems).toEqual([]);
  });
}
