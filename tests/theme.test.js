import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { chromium } from "playwright-core";

test("本棚の紙色を各画面で共有し、システムのダークモードでも明るく表示", async (t) => {
  const server = spawn(process.execPath, ["dist/server.js"], {
    env: { PATH: process.env.PATH, PORT: "0", TEST_DB: ":memory:" },
  });
  t.after(() => server.kill());
  const [line] = await once(server.stdout, "data");
  const url = line.toString().trim().split(" ").at(-1);
  const browser = await chromium.launch({ channel: "chrome" });
  t.after(() => browser.close());

  for (const [width, colorScheme] of [[390, "dark"], [1200, "light"]]) {
    const page = await browser.newPage({
      viewport: { width, height: 844 }, colorScheme, serviceWorkers: "block",
    });
    await page.goto(url);
    async function checkScreen(selector) {
      await page.locator(selector).waitFor();
      const colors = await page.evaluate(() => {
        const root = getComputedStyle(document.documentElement);
        return [root.backgroundColor, root.color, root.colorScheme];
      });
      assert.deepEqual(colors, ["rgb(243, 238, 228)", "rgb(48, 40, 30)", "light"]);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    await checkScreen(".shelves");
    const wood = await page.locator(".shelves").evaluate((el) => getComputedStyle(el).backgroundImage);
    assert.match(wood, /repeating-linear-gradient/);
    await page.click("[data-show-examples]");
    await page.locator(".volume").first().click();
    await checkScreen(".reader");
    await page.locator("[data-action=review]").click();
    await checkScreen("#dashboard");
    assert.equal(await page.locator(".learning-dashboard").evaluate((el) => getComputedStyle(el).backgroundColor), "rgb(255, 253, 250)");
    assert.equal(await page.locator("[data-dash-period][aria-pressed=true]").evaluate((el) => getComputedStyle(el).backgroundColor), "rgb(128, 87, 57)");
    await page.locator("[data-action=roadmap]").click();
    await checkScreen(".reading-roadmap");
    await page.getByRole("button", { name: "検索", exact: true }).click();
    await checkScreen(".library-search");
    await page.close();
  }
});
