import { test, expect, devices, type Page } from "@playwright/test";

/**
 * The guide must never obstruct the journey.
 *
 * Regression for an external tester's report (Brave, Android): "Your First Walk (1/3)"
 * stayed above the Add Tree form and its close control could not be used.
 * A fresh wanderer who taps Add Tree lands on /add-tree, which auto-completes
 * "Contribute" — hence 1/3 — while the Add Tree dialog is open beneath the card.
 *
 * Synthetic state only: every non-local request is answered locally, so nothing
 * reaches production. Screenshots are written to FIRST_WALK_SHOTS when set.
 */
const { defaultBrowserType: _ignored, ...pixel7 } = devices["Pixel 7"];
test.use({ ...pixel7, serviceWorkers: "block" });

const SHOTS = process.env.FIRST_WALK_SHOTS;

async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

test.beforeEach(async ({ page }) => {
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (["127.0.0.1", "localhost"].includes(url.hostname)) return route.continue();
    return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
  });
  await page.addInitScript(() => {
    // Seed once per test so reloads keep whatever the wanderer chose.
    if (sessionStorage.getItem("first-walk-seeded")) return;
    sessionStorage.setItem("first-walk-seeded", "1");
    localStorage.removeItem("s33d_first_walk");
    localStorage.setItem("s33d-blessing-dismissed", "1");
    localStorage.setItem("s33d-map-ritual-seen", "1");
  });
});

test("a fresh wanderer can complete the first Add Tree step without the First Walk in the way", async ({ page }) => {
  await page.goto("/add-tree");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await page.waitForTimeout(2500); // past the trail's entrance delay

  await shot(page, "1-add-tree-fresh");
  await expect(page.getByText("Your First Walk")).toHaveCount(0);

  // Draft some synthetic input and confirm it survives focus changes.
  const w3w = page.getByPlaceholder("filled.count.soap");
  await w3w.scrollIntoViewIfNeeded();
  await w3w.fill("synthetic.test.grove");
  await w3w.blur();
  await page.waitForTimeout(300);
  await expect(w3w).toHaveValue("synthetic.test.grove");
  await expect(page.getByText("Your First Walk")).toHaveCount(0);

  const cont = dialog.getByRole("button", { name: "Continue", exact: true });
  await expect(cont).toBeInViewport();
  await shot(page, "2-add-tree-drafted");
});

test("the First Walk offers full-size minimise and close controls, and remembers a minimised walk", async ({ page }) => {
  await page.goto("/roadmap");
  await page.waitForTimeout(2500);
  await shot(page, "3-trail-open");
  const trail = page.getByRole("region", { name: "Your First Walk" });
  await expect(trail).toBeVisible({ timeout: 15_000 });

  for (const name of ["Minimise Your First Walk", "Close Your First Walk"]) {
    const box = await page.getByRole("button", { name }).boundingBox();
    expect(box!.width).toBeGreaterThanOrEqual(44);
    expect(box!.height).toBeGreaterThanOrEqual(44);
  }

  await page.getByRole("button", { name: "Minimise Your First Walk" }).click();
  await expect(trail).toHaveCount(0);
  const pill = page.getByRole("button", { name: /Open Your First Walk/ });
  await expect(pill).toBeVisible();
  expect((await pill.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await shot(page, "4-trail-minimised");

  await page.reload();
  await expect(page.getByRole("button", { name: /Open Your First Walk/ })).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: /Open Your First Walk/ }).click();
  await expect(page.getByRole("region", { name: "Your First Walk" })).toBeVisible();

  await page.getByRole("button", { name: "Close Your First Walk" }).click();
  await page.reload();
  await page.waitForTimeout(2500);
  await expect(page.getByText("Your First Walk")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Open Your First Walk/ })).toHaveCount(0);
});
