import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { chromium } from "playwright-core";
import { jstDate, validMoney } from "../learning/model.js";

test("月次記録の金額・対象期間・確定状況と予算の境界", () => {
  const today = "2026-12-30";
  const month = {
    kind: "money-month", month: "2026-11", checkedOn: today, status: "confirmed",
    source: "bank", cards: [{ card: "サンプル", yen: 20000 }],
  };
  assert.ok(validMoney(month, today));
  assert.ok(validMoney({ ...month, cards: [] }, today));
  assert.ok(!validMoney({ ...month, status: "provisional", cards: [] }, today));
  assert.ok(!validMoney({ ...month, month: "2026-12" }, today));
  assert.ok(!validMoney({ ...month, checkedOn: "2026-12-31" }, today));
  assert.ok(!validMoney({ ...month, cards: [{ card: "オリコ", yen: 100 }] }, today));
  assert.ok(!validMoney({ ...month, cards: [{ card: "サンプル", yen: 1.1 }] }, today));
  assert.ok(!validMoney({ ...month, cards: [...month.cards, { card: "ｻﾝﾌﾟﾙ", yen: 10 }] }, today));
  assert.ok(!validMoney({ ...month, accountNumber: "fixture" }, today));
  assert.ok(!validMoney({ kind: "money-budget", ideal: 100, limit: 50 }, today));
  assert.ok(validMoney({ kind: "money-budget", ideal: null, limit: 50 }, today));
});

test("カード月次APIと390px画面で予算・訂正・未取得を表示", async (t) => {
  const server = spawn(process.execPath, ["dist/server.js"], {
    env: { PATH: process.env.PATH, PORT: "0", TEST_DB: ":memory:" },
  });
  t.after(() => server.kill());
  const [line] = await once(server.stdout, "data");
  const url = line.toString().trim().split(" ").at(-1);
  const send = (route, data) => fetch(url + route, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
  });
  const month = {
    id: crypto.randomUUID(), time: Date.now() - 1000, kind: "money-month",
    month: jstDate().slice(0, 7), checkedOn: jstDate(), source: "money-forward",
    status: "provisional", cards: [{ card: "合成カード", yen: 25000 }],
  };
  assert.equal((await send("/save", month)).status, 200);
  assert.equal((await send("/save", month)).status, 200);
  assert.equal((await send("/save", { ...month, status: "confirmed" })).status, 400);
  const browser = await chromium.launch({ channel: "chrome" });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(url);
  await page.getByRole("link", { name: "お金", exact: true }).click();
  await page.getByText("25,000 円", { exact: true }).first().waitFor();
  assert.equal(await page.locator(".money-bars progress").count(), 1);
  assert.equal(await page.locator(".money-bars").getByText("未取得").count(), 11);
  await page.getByText("予算を編集", { exact: true }).click();
  await page.getByLabel("理想額（円）").fill("20000");
  await page.getByLabel("上限額（円）").fill("30000");
  await page.getByRole("button", { name: "予算を保存" }).click();
  await page.getByText("5,000 円超過", { exact: false }).waitFor();
  await page.getByText("この月の記録を訂正", { exact: true }).click();
  await page.locator("#money-save-month").getByLabel("引き落とし額（円）").fill("19000");
  await page.getByRole("button", { name: "月の記録を保存" }).click();
  await page.getByText("月の記録を保存しました。", { exact: true }).waitFor();
  assert.equal(await page.locator(".money-bars progress").getAttribute("value"), "19000");
  assert.equal((await (await send("/list", {})).json()).filter((row) => row.kind === "money-month").length, 2);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.getByRole("link", { name: "← 学習の本棚" }).click();
  await page.locator(".shelves").waitFor();
});
