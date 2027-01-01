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
    status: "provisional", cards: [{ card: "合成カードA", yen: 20000 }, { card: "合成カードB", yen: 5000 }],
  };
  assert.equal((await send("/save", month)).status, 200);
  assert.equal((await send("/save", month)).status, 200);
  assert.equal((await send("/save", { ...month, status: "confirmed" })).status, 400);
  const monthAgo = (offset) => {
    const date = new Date(month.month + "-01T00:00:00Z");
    date.setUTCMonth(date.getUTCMonth() - offset);
    return date.toISOString().slice(0, 7);
  };
  for (const [offset, cards] of [
    [1, [{ card: "合成カードA", yen: 12500 }]],
    [2, []],
  ]) {
    const earlier = { ...month, id: crypto.randomUUID(), month: monthAgo(offset), cards, status: "confirmed" };
    assert.equal((await send("/save", earlier)).status, 200);
  }
  const goals = {
    id: crypto.randomUUID(), time: Date.now(), kind: "money-goal", year: 2031,
    assetMust: 1000000, assetWant: 2000000, cashMust: 100000, cashWant: 200000,
    nisaMonthly: 5000, idecoMonthly: 3000,
  };
  const assets = {
    id: crypto.randomUUID(), time: Date.now(), kind: "money-assets", checkedOn: jstDate(),
    source: "manual", total: 750000, cash: 125000, funds: 525000, pension: 100000,
    cashPartialAsOf: "2000-01-01",
  };
  assert.equal((await send("/save", goals)).status, 200);
  assert.equal((await send("/save", assets)).status, 200);
  assert.equal((await send("/save", { ...assets, total: 0 })).status, 400);
  const cashflow = {
    id: crypto.randomUUID(), time: Date.now(), kind: "money-cashflow",
    bank: [{ label: "合成の口座固定費", yen: 5000 }],
    card: [{ label: "合成のカード固定費", yen: 10000 }],
    income: { from: "2031-03", yen: 50000 },
    overrides: [{ month: "2031-02", yen: 0 }],
  };
  assert.equal((await send("/save", cashflow)).status, 200);
  assert.equal((await send("/save", { ...cashflow, overrides: [cashflow.overrides[0], cashflow.overrides[0]] })).status, 400);
  const annualPlan = {
    id: crypto.randomUUID(), time: Date.now(), kind: "money-plan", year: 2031,
    fromMonth: 3, income: 100000,
    annual: [{ label: "合成の買い物費", yen: 105000 }, { label: "合成の趣味費", yen: 150000 }],
    fixed: [{ label: "合成の固定費", yen: 20000 }],
    variable: [{ label: "合成の生活費", yen: 5000 }],
    saving: [{ label: "合成の積立", yen: 10000 }], reductions: [],
  };
  assert.equal((await send("/save", annualPlan)).status, 200);
  const browser = await chromium.launch({ channel: "chrome" });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
  await page.goto(url);
  await page.getByRole("link", { name: "お金", exact: true }).click();
  await page.getByText("25,000 円", { exact: true }).first().waitFor();
  await page.getByRole("heading", { name: "2031年の特別費予算" }).waitFor();
  const special = page.locator(".plan-grid");
  await special.getByText("家計全体の年間支出とは別", { exact: false }).waitFor();
  const specialRows = special.locator(".plan-line");
  assert.deepEqual(await specialRows.nth(1).locator("b, span:last-child").allTextContents(), ["105,000円", "9,000円"]);
  assert.deepEqual(await specialRows.nth(2).locator("b, span:last-child").allTextContents(), ["150,000円", "13,000円"]);
  assert.deepEqual(await specialRows.nth(3).locator("b").allTextContents(), ["255,000円", "22,000円"]);
  const allocationLabels = await special.locator("details.allocation summary").allTextContents();
  assert.ok(allocationLabels.some(text => text.includes("生活費（変動費）") && text.includes("5,000 円")));
  assert.ok(allocationLabels.some(text => text.includes("特別費の積立") && text.includes("22,000 円")));
  assert.ok(allocationLabels.some(text => text.includes("貯蓄・投資") && text.includes("10,000 円")));
  const allocationParts = special.locator(".plan-strip rect");
  assert.deepEqual(await allocationParts.evaluateAll(items => items.map(item => Number(item.getAttribute("width")))),
    [20, 5, 22, 10, 43]);
  assert.equal(await allocationParts.evaluateAll(items => new Set(items.map(item => getComputedStyle(item).fill)).size),5);
  await special.getByText("クレカ予算を設定", { exact: true }).click();
  await special.getByText("カードの支払い枠です。", { exact: false }).waitFor();
  await special.getByText("クレカ予算を設定", { exact: true }).click();
  assert.equal(await page.locator(".money-view > .money-dashboard > section").count(), 4);
  await page.getByRole("heading", { name: "目標 ・ 2031年" }).waitFor();
  await page.getByText("750,000 円", { exact: true }).waitFor();
  await page.getByText("MUST 75%", { exact: false }).waitFor();
  assert.equal(await page.locator(".money-scroll").evaluate((el) => el.scrollWidth > el.clientWidth), true);
  const chart = page.locator(".money-chart");
  const recent = chart.locator(`[data-money-bar="${month.month}"]`);
  const previous = chart.locator(`[data-money-bar="${monthAgo(1)}"]`);
  const zero = chart.locator(`[data-money-bar="${monthAgo(2)}"]`);
  const segments = chart.locator(".money-segment");
  assert.equal(await segments.count(), 3);
  assert.equal(await segments.nth(1).getAttribute("fill"), await segments.first().getAttribute("fill"));
  assert.ok(Number(await segments.nth(1).getAttribute("height")) >
    Number(await segments.nth(2).getAttribute("height")));
  assert.equal(await chart.locator(".money-missing-mark").count(), 9);
  assert.equal(await recent.getByText("未確定").count(), 1);
  assert.equal(await zero.getByText("0円", { exact: true }).count(), 1);
  const tooltip = chart.getByRole("tooltip");
  await segments.nth(1).hover();
  await tooltip.getByText("20,000 円", { exact: true }).waitFor();
  await segments.nth(2).hover();
  await tooltip.getByText("合成カードB", { exact: true }).waitFor();
  await tooltip.getByText(month.month + " ・ 未確定", { exact: true }).waitFor();
  await tooltip.getByText("5,000 円", { exact: true }).waitFor();
  assert.ok(await tooltip.evaluate((el) => {
    const box = el.getBoundingClientRect();
    return box.left >= 0 && box.right <= document.documentElement.clientWidth &&
      box.top >= 0 && box.bottom <= document.documentElement.clientHeight;
  }));
  await page.getByRole("heading", { name: "月ごとの引き落とし額" }).hover();
  await tooltip.waitFor({ state: "hidden" });
  await segments.nth(2).focus();
  await tooltip.getByText("5,000 円", { exact: true }).waitFor();
  await page.keyboard.press("Escape");
  await tooltip.waitFor({ state: "hidden" });
  await page.keyboard.press("Enter");
  await tooltip.waitFor();
  await segments.nth(1).tap();
  await tooltip.getByText("20,000 円", { exact: true }).waitFor();
  await page.getByRole("heading", { name: "月ごとの引き落とし額" }).tap();
  await tooltip.waitFor({ state: "hidden" });
  await previous.focus();
  await page.keyboard.press("Enter");
  await chart.locator("#money-chart-detail").getByText("12,500 円", { exact: true }).waitFor();
  assert.equal(await previous.getAttribute("aria-pressed"), "true");
  assert.equal(await page.locator(".money-legend").getByText("合成カードA", { exact: true }).count(), 1);
  await page.getByText("クレカ予算を設定", { exact: true }).click();
  await page.getByLabel("理想額（円）").fill("20000");
  await page.getByLabel("上限額（円）").fill("30000");
  await page.getByRole("button", { name: "予算を保存" }).click();
  await page.getByText("予算を保存しました。", { exact: true }).waitFor();
  const savedBudgets = (await (await send("/list", {})).json()).filter(row => row.kind === "money-budget");
  assert.equal(savedBudgets.at(-1).ideal, 20000);
  assert.equal(savedBudgets.at(-1).limit, 30000);
  assert.equal(await chart.locator(".money-marker").count(), 2);
  const marker = chart.locator(".money-marker-limit");
  assert.equal(await marker.getAttribute("y1"), await marker.getAttribute("y2"));
  await page.getByText("この月の記録を訂正", { exact: true }).click();
  await page.locator("#money-save-month").getByLabel("引き落とし額（円）").first().fill("14000");
  await page.getByRole("button", { name: "月の記録を保存" }).click();
  await page.getByText("月の記録を保存しました。", { exact: true }).waitFor();
  assert.match(await recent.getAttribute("aria-label"), /19,000 円/);
  assert.equal((await (await send("/list", {})).json()).filter((row) => row.kind === "money-month").length, 4);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.equal(await page.getByRole("heading", { name: "クレカ予算と実績" }).count(), 0);
  assert.equal(await page.locator(".money-scenarios").count(), 0);
  assert.equal(await page.locator(".plan-grid #money-save-budget").count(), 1);
  await page.getByText("固定費・手取り見込みを編集", { exact: true }).click();
  await page.locator('#money-save-cashflow [name="bank-yen"]').first().fill("6000");
  await page.getByRole("button", { name: "固定費・手取り見込みを保存" }).click();
  await page.getByText("固定費・手取り見込みを保存しました。", { exact: true }).waitFor();
  await page.locator(".money-cashflow").getByText("6,000 円", { exact: true }).first().waitFor();
  await page.getByText("クレカ予算を編集", { exact: true }).click();
  await page.getByLabel("理想額（円）").fill("21000");
  await page.getByRole("button", { name: "予算を保存" }).click();
  await page.getByText("予算を保存しました。", { exact: true }).waitFor();
  assert.equal(await page.locator(".money-scenarios").count(), 0);
  await page.getByText("固定費・手取り見込みを編集", { exact: true }).click();
  await page.getByLabel("通勤手当の仮額（円）").fill("3000");
  await page.getByRole("button", { name: "固定費・手取り見込みを保存" }).click();
  await page.locator(".money-cashflow").getByText("53,000 円", { exact: true }).waitFor();
  await page.reload();
  await page.locator(".money-cashflow").getByText("53,000 円", { exact: true }).waitFor();
  await page.getByText("目標を編集", { exact: true }).click();
  await page.getByLabel("総資産 WANT（円）").fill("3000000");
  await page.getByRole("button", { name: "目標を保存" }).click();
  await page.getByText("目標を保存しました。", { exact: true }).waitFor();
  await page.getByText("資産残高を編集", { exact: true }).click();
  await page.getByLabel("総資産（円）", { exact: true }).fill("800000");
  await page.getByRole("button", { name: "資産残高を保存" }).click();
  await page.getByText("資産残高を保存しました。", { exact: true }).waitFor();
  await page.reload();
  await page.getByText("800,000 円", { exact: true }).waitFor();
  await page.getByText("300万円", { exact: true }).waitFor();
  await page.setViewportSize({width:1200,height:900});
  assert.equal(await page.locator(".money-dashboard").evaluate(el => getComputedStyle(el).gridTemplateColumns.split(" ").length),2);
  assert.equal(await page.locator(".plan-grid").evaluate(el => getComputedStyle(el).gridTemplateColumns.split(" ").length),2);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.setViewportSize({width:390,height:844});
  await page.getByRole("link", { name: "← 学習の本棚" }).click();
  await page.locator(".shelves").waitFor();
});

test("年間特別費が未登録でも家計配分内でクレカ予算を編集できる", async t => {
  const server = spawn(process.execPath, ["dist/server.js"], {env:{PATH:process.env.PATH,PORT:"0",TEST_DB:":memory:"}});
  t.after(()=>server.kill());
  const [line] = await once(server.stdout,"data");
  const url = line.toString().trim().split(" ").at(-1);
  const browser = await chromium.launch({channel:"chrome"});
  t.after(()=>browser.close());
  const page = await browser.newPage({viewport:{width:390,height:844},serviceWorkers:"block"});
  await page.goto(url);
  await page.getByRole("link",{name:"お金",exact:true}).click();
  await page.getByRole("heading",{name:"毎月の家計配分"}).waitFor();
  assert.equal(await page.locator(".plan-grid").count(),0);
  assert.equal(await page.locator(".money-view > .money-dashboard > section").count(),4);
  const household = page.locator('[aria-labelledby="money-budget-title"]');
  await household.getByText("クレカ予算を設定",{exact:true}).click();
  await household.getByLabel("理想額（円）").fill("20000");
  await household.getByLabel("上限額（円）").fill("30000");
  await household.getByRole("button",{name:"予算を保存"}).click();
  await page.getByText("予算を保存しました。",{exact:true}).waitFor();
  assert.equal(await household.getByText("クレカ予算を編集",{exact:true}).count(),1);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
});
