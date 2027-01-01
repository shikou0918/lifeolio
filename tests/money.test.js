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
  const goal = { kind: "money-goal", year: 2031, assetMust: 100000, assetWant: 200000 };
  assert.ok(validMoney({ ...goal, contributions: [] }, today));
  assert.ok(validMoney({ ...goal, contributions: [{ label: "家の積立", yen: 3000 }] }, today));
  assert.ok(validMoney({ ...goal, nisaMonthly: 3000, idecoMonthly: 2000 }, today));
  assert.ok(!validMoney({ ...goal, contributions: [{ label: "", yen: 3000 }] }, today));
});

test("家計配分は未登録項目と収入ゼロの状態から始められる", () => {
  const plan = {kind:"money-plan",year:2031,fromMonth:1,income:0,annual:[],fixed:[],variable:[],saving:[],reductions:[]};
  assert.ok(validMoney(plan));
  assert.ok(!validMoney({...plan,annual:[{label:"",yen:0}]}));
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
    card: [{ label: "合成NISA", yen: 5000 }, { label: "合成のカード固定費", yen: 5000 }],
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
    variable: [{ label: "合成の生活費", yen: 5000 }, { label: "合成の旅行積立", yen: 7000 }],
    saving: [{ label: "合成の積立", yen: 10000 }], reductions: [],
  };
  assert.equal((await send("/save", annualPlan)).status, 200);
  const browser = await chromium.launch({ channel: "chrome" });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
  await page.goto(url);
  await page.getByRole("link", { name: "お金", exact: true }).click();
  await page.getByText("25,000 円", { exact: true }).first().waitFor();
  const household = page.locator(".household-grid");
  const distribution = household.locator(".household-distribution");
  const specialBudget = distribution.locator("details.allocation").filter({ hasText: "特別費（月予算）" });
  assert.equal(await page.locator(".household-special").count(), 0);
  assert.equal(await specialBudget.locator(".allocation-special").evaluate(el => el.checkVisibility()), false);
  await specialBudget.locator("summary").click();
  await specialBudget.getByText("2031年の特別費予算", { exact: true }).waitFor();
  const specialRows = specialBudget.locator(".special-budget-table tbody tr");
  assert.deepEqual(await specialRows.nth(0).locator("th, td").allTextContents(), ["合成の買い物費", "9,000円", "105,000円"]);
  assert.deepEqual(await specialRows.nth(1).locator("th, td").allTextContents(), ["合成の趣味費", "13,000円", "150,000円"]);
  assert.deepEqual(await specialBudget.locator(".special-budget-table tfoot tr").locator("th, td").allTextContents(), ["合計", "22,000円", "255,000円"]);
  await specialBudget.locator("summary").click();
  assert.equal(await specialBudget.locator(".allocation-special").evaluate(el => el.checkVisibility()), false);
  const allocationLabels = await distribution.locator("details.allocation summary").allTextContents();
  assert.ok(allocationLabels.some(text => text.includes("生活費（変動費）") && text.includes("12,000 円")));
  assert.ok(allocationLabels.some(text => text.includes("特別費（月予算）") && text.includes("22,000 円")));
  assert.ok(allocationLabels.some(text => text.includes("貯蓄・投資") && text.includes("10,000 円")));
  const categoryTexts = await distribution.locator("details.allocation summary").allTextContents();
  const amountIn = text => Number(text.match(/[\d,]+(?=\s*円)/)?.[0].replaceAll(",", ""));
  const categoryAmounts = categoryTexts.map(amountIn);
  const reserveAmount = amountIn(await distribution.locator(".plan-reserve").innerText());
  assert.deepEqual([...categoryAmounts, reserveAmount], [20000, 12000, 22000, 10000, 36000]);
  assert.equal(categoryAmounts.reduce((sum, amount) => sum + amount, reserveAmount), 100000);
  assert.equal(await distribution.locator(".plan-strip, .plan-dot").count(), 0);
  await household.getByText("クレカ予算を設定", { exact: true }).click();
  await household.getByText("カードの支払い枠です。", { exact: false }).waitFor();
  await household.getByText("クレカ予算を設定", { exact: true }).click();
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
  const invoice = household.locator(".credit-forecast");
  await invoice.locator(".credit-invoice-total").getByText("37,000 円", { exact: true }).waitFor();
  const equation = invoice.locator(".credit-equation");
  const assertMatchingPalette = async () => {
    const matches = await invoice.evaluate(el => ["term-fixed", "term-living", "term-special"].map(tone => {
      const formula = el.querySelector(`.credit-equation-term.${tone}`);
      const detail = el.querySelector(`.credit-cost.${tone}`);
      return getComputedStyle(formula).backgroundColor === getComputedStyle(detail).backgroundColor &&
        getComputedStyle(formula).color === getComputedStyle(detail.querySelector("h4")).color;
    }));
    assert.deepEqual(matches, [true, true, true]);
  };
  assert.deepEqual(await equation.locator(".credit-equation-term span").allTextContents(),
    ["クレカ固定費", "日常生活費", "特別費（月予算）"]);
  const equationAmounts = await equation.locator(".credit-equation-term strong").allTextContents();
  const amountValue = text => Number(text.match(/[\d,]+/)?.[0].replaceAll(",", ""));
  const equationTotal = await equation.locator(".credit-equation-total strong").innerText();
  assert.equal(equationAmounts.map(amountValue).reduce((sum, amount) => sum + amount, 0), amountValue(equationTotal));
  assert.equal(equationTotal, "37,000 円");
  assert.ok(await equation.evaluate(el => el.scrollWidth <= el.clientWidth));
  await assertMatchingPalette();
  assert.equal(await invoice.locator(".credit-cost").count(), 3);
  await invoice.locator(".credit-cost").nth(2).getByText("特別費（月予算）", { exact: false }).waitFor();
  await invoice.locator(".credit-cost").nth(2).getByText("22,000 円", { exact: true }).waitFor();
  const idealScenario = invoice.locator(".credit-scenario").nth(0);
  const limitScenario = invoice.locator(".credit-scenario").nth(1);
  await idealScenario.getByText("理想を 17,000 円超過", { exact: true }).waitFor();
  await idealScenario.getByText("+75,000 円", { exact: true }).waitFor();
  await limitScenario.getByText("上限を 7,000 円超過", { exact: true }).waitFor();
  await limitScenario.getByText("+65,000 円", { exact: true }).waitFor();
  await invoice.locator("dt").getByText("月予算から見た差", { exact: true }).first().waitFor();
  assert.equal(await invoice.locator(".dash-note").innerText(),
    "現金増加＝通常月の手取り − 銀行引落 − 各列のクレカ予算（他の現金払い・臨時支出がない場合）。");
  assert.equal(await idealScenario.locator("h4 span").getByText("クレカ予算", { exact: true }).count(), 1);
  assert.equal(await idealScenario.locator(".is-positive").count(), 1);
  assert.equal(await idealScenario.locator(".is-negative").count(), 1);
  const lowerIncomePlan = { ...annualPlan, id: crypto.randomUUID(), time: Date.now() + 1000, income: 10000 };
  assert.equal((await send("/save", lowerIncomePlan)).status, 200);
  await page.reload();
  await page.locator(".credit-scenario").first().locator(".is-negative").getByText("−15,000 円", { exact: true }).waitFor();
  assert.equal((await send("/save", { ...annualPlan, id: crypto.randomUUID(), time: Date.now() + 2000 })).status, 200);
  await page.reload();
  await page.locator(".credit-scenario").first().getByText("+75,000 円", { exact: true }).waitFor();
  await invoice.getByText("合成のカード固定費", { exact: true }).waitFor();
  await invoice.getByText("合成NISA", { exact: true }).waitFor();
  await invoice.getByText("合成の生活費", { exact: true }).waitFor();
  assert.equal(await invoice.getByText("合成の旅行積立", { exact: false }).count(), 0);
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
  assert.equal(await household.locator("#money-save-budget").count(), 1);
  await page.getByText("固定費・手取り見込みを編集", { exact: true }).click();
  await page.locator('#money-save-cashflow [name="bank-yen"]').first().fill("6000");
  await page.getByRole("button", { name: "固定費・手取り見込みを保存" }).click();
  await page.getByText("固定費・手取り見込みを保存しました。", { exact: true }).waitFor();
  await page.getByText("固定費・手取り見込みの明細", { exact: true }).click();
  await page.locator(".money-cashflow").getByText("6,000 円", { exact: true }).first().waitFor();
  await page.getByText("クレカ予算を編集", { exact: true }).click();
  await page.getByLabel("理想額（円）").fill("21000");
  await page.getByRole("button", { name: "予算を保存" }).click();
  await page.getByText("予算を保存しました。", { exact: true }).waitFor();
  assert.equal(await page.locator(".money-scenarios").count(), 0);
  await page.getByText("固定費・手取り見込みを編集", { exact: true }).click();
  await page.getByLabel("通勤手当の仮額（円）").fill("3000");
  await page.getByRole("button", { name: "固定費・手取り見込みを保存" }).click();
  await page.getByText("固定費・手取り見込みの明細", { exact: true }).click();
  await page.locator(".money-cashflow").getByText("53,000 円", { exact: true }).waitFor();
  await page.reload();
  await page.getByText("固定費・手取り見込みの明細", { exact: true }).click();
  await page.locator(".money-cashflow").getByText("53,000 円", { exact: true }).waitFor();
  await page.getByText("目標を編集", { exact: true }).click();
  await page.getByLabel("総資産 WANT（円）").fill("3000000");
  await page.locator('#money-save-goal [name="contributions-label"]').first().fill("合成積立A");
  await page.locator('#money-save-goal [name="contributions-yen"]').first().fill("7000");
  await page.locator('#money-save-goal [data-plan-add="contributions"]').click();
  await page.locator('#money-save-goal [name="contributions-label"]').nth(2).fill("合成積立B");
  await page.locator('#money-save-goal [name="contributions-yen"]').nth(2).fill("4000");
  await page.getByRole("button", { name: "目標を保存" }).click();
  await page.getByText("目標を保存しました。", { exact: true }).waitFor();
  const goalPanel = page.locator('[aria-labelledby="money-goal-title"]');
  await goalPanel.locator("dd").nth(1).getByText("合成積立A 7,000 円", { exact: false }).waitFor();
  await goalPanel.locator("dd").nth(1).getByText("合成積立B 4,000 円", { exact: false }).waitFor();
  const goalHistory = (await (await send("/list", {})).json()).filter(row => row.kind === "money-goal");
  assert.ok(goalHistory.some(row => row.nisaMonthly === 5000 && row.idecoMonthly === 3000));
  assert.deepEqual(goalHistory.find(row => Array.isArray(row.contributions))?.contributions,
    [{label:"合成積立A",yen:7000},{label:"iDeCo",yen:3000},{label:"合成積立B",yen:4000}]);
  await page.getByText("資産残高を編集", { exact: true }).click();
  await page.getByLabel("総資産（円）", { exact: true }).fill("800000");
  await page.getByRole("button", { name: "資産残高を保存" }).click();
  await page.getByText("資産残高を保存しました。", { exact: true }).waitFor();
  await page.reload();
  await page.getByText("800,000 円", { exact: true }).waitFor();
  await page.getByText("300万円", { exact: true }).waitFor();
  await page.setViewportSize({width:1200,height:900});
  assert.equal(await page.locator(".money-dashboard").evaluate(el => getComputedStyle(el).gridTemplateColumns.split(" ").length),2);
  assert.ok(await equation.evaluate(el=>el.scrollWidth<=el.clientWidth));
  await assertMatchingPalette();
  assert.equal(await household.evaluate(el => getComputedStyle(el).gridTemplateColumns.split(" ").length),2);
  assert.equal(await specialBudget.locator(".allocation-special").evaluate(el=>el.checkVisibility()),false);
  await specialBudget.locator("summary").click();
  await specialBudget.locator(".special-budget-table tfoot").getByText("255,000円", {exact:true}).waitFor();
  assert.ok(await specialBudget.evaluate(el=>el.scrollWidth<=el.clientWidth));
  await specialBudget.locator("summary").click();
  assert.equal(await specialBudget.locator(".allocation-special").evaluate(el=>el.checkVisibility()),false);
  const desktop = await page.evaluate(() => {
    const box = selector => document.querySelector(selector).getBoundingClientRect();
    const goal=box('[aria-labelledby="money-goal-title"]');
    const assets=box('[aria-labelledby="money-asset-title"]');
    const household=box('[aria-labelledby="money-budget-title"]');
    const history=box('[aria-labelledby="money-card-title"]');
    return [Math.abs(goal.top-assets.top)<2, household.width>goal.width*1.8,
      history.width>goal.width*1.8, household.top>goal.bottom, history.top>household.bottom];
  });
  assert.deepEqual(desktop,[true,true,true,true,true]);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.getByText("クレカ予算を編集", { exact: true }).click();
  await page.getByLabel("理想額（円）").fill("37000");
  await page.getByLabel("上限額（円）").fill("40000");
  await page.getByRole("button", { name: "予算を保存" }).click();
  await page.getByText("予算を保存しました。", { exact: true }).waitFor();
  await page.locator(".credit-scenario").nth(0).getByText("理想額と一致", { exact: true }).waitFor();
  await page.locator(".credit-scenario").nth(1).getByText("上限まであと 3,000 円", { exact: true }).waitFor();
  await page.setViewportSize({width:390,height:844});
  assert.equal(await household.evaluate(el => getComputedStyle(el).gridTemplateColumns.split(" ").length),1);
  const mobileTops = await page.evaluate(() => ['money-goal-title','money-asset-title','money-budget-title','money-card-title']
    .map(id=>document.getElementById(id).closest('section').getBoundingClientRect().top));
  assert.ok(mobileTops.every((top,index)=>index===0||top>mobileTops[index-1]));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.getByRole("link", { name: "← 学習の本棚" }).click();
  await page.locator(".shelves").waitFor();
});

test("年間特別費が未登録でも家計配分内でクレカ予算を編集できる", async t => {
  const server = spawn(process.execPath, ["dist/server.js"], {env:{PATH:process.env.PATH,PORT:"0",TEST_DB:":memory:"}});
  t.after(()=>server.kill());
  const [line] = await once(server.stdout,"data");
  const url = line.toString().trim().split(" ").at(-1);
  const send = (route,data) => fetch(url+route,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
  const browser = await chromium.launch({channel:"chrome"});
  t.after(()=>browser.close());
  const page = await browser.newPage({viewport:{width:390,height:844},serviceWorkers:"block"});
  await page.goto(url);
  await page.getByRole("link",{name:"お金",exact:true}).click();
  await page.getByRole("heading",{name:"毎月の家計配分"}).waitFor();
  assert.equal(await page.locator(".household-grid").count(),1);
  await page.getByText("家計配分が未登録です。",{exact:false}).waitFor();
  assert.equal(await page.locator(".household-special").count(),0);
  assert.equal(await page.locator(".money-view > .money-dashboard > section").count(),4);
  const household = page.locator('[aria-labelledby="money-budget-title"]');
  await household.getByText("クレカ予算を設定",{exact:true}).click();
  await household.getByLabel("理想額（円）").fill("20000");
  await household.getByLabel("上限額（円）").fill("30000");
  await household.getByRole("button",{name:"予算を保存"}).click();
  await page.getByText("予算を保存しました。",{exact:true}).waitFor();
  assert.equal(await household.getByText("クレカ予算を編集",{exact:true}).count(),1);
  await household.locator(".credit-forecast .credit-invoice-total").getByText("算出不可",{exact:true}).waitFor();
  assert.equal(await household.locator(".credit-scenario .is-unknown").count(),4);
  assert.equal(await household.locator(".credit-equation").count(),0);
  const editor=household.locator(".money-plan-editor");
  await editor.locator("summary").click();
  assert.ok(await editor.evaluate(el=>el.scrollWidth<=el.clientWidth));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await editor.locator('[name="year"]').fill("2031");
  await editor.locator('[name="income-from"]').fill("2031-01");
  await editor.locator('[name="income"]').fill("0");
  await editor.getByRole("button",{name:"家計配分を保存"}).click();
  await page.getByText("家計配分を保存しました。",{exact:true}).waitFor();
  const plans=(await (await send("/list",{})).json()).filter(row=>row.kind==="money-plan");
  assert.equal(plans.length,1);
  assert.equal(plans[0].income,0);
  assert.deepEqual(plans[0].annual,[]);
  assert.deepEqual(plans[0].fixed,[]);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
});

test("固定費を引落方法別に照合し投資と完済減額を二重計上しない", async t => {
  const server = spawn(process.execPath, ["dist/server.js"], {env:{PATH:process.env.PATH,PORT:"0",TEST_DB:":memory:"}});
  t.after(()=>server.kill());
  const [line] = await once(server.stdout,"data");
  const url = line.toString().trim().split(" ").at(-1);
  const send = (route, data) => fetch(url + route, {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
  const now = Date.now();
  const plan = {
    id:crypto.randomUUID(),time:now,kind:"money-plan",year:2031,fromMonth:1,income:50000,
    annual:[{label:"合成特別費",yen:12000}],fixed:[{label:"合成固定費",yen:20000}],
    variable:[{label:"合成生活費",yen:10000}],
    saving:[{label:"合成NISA",yen:5000},{label:"合成iDeCo",yen:3000},{label:"現金貯金",yen:6000}],
    reductions:[{label:"合成支払先不明の完済",yen:2000}],
  };
  const cashflow = {
    id:crypto.randomUUID(),time:now,kind:"money-cashflow",
    bank:[{label:"合成家賃",yen:12000},{label:"合成iDeCo",yen:3000}],
    card:[{label:"合成NISA",yen:5000},{label:"合成通信費",yen:8000}],
    income:{from:"2031-01",yen:50000},overrides:[],
  };
  const budget={id:crypto.randomUUID(),time:now,kind:"money-budget",ideal:20000,limit:30000};
  for(const event of [plan,cashflow,budget]) assert.equal((await send("/save",event)).status,200);
  const browser=await chromium.launch({channel:"chrome"});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:390,height:844}});
  await page.goto(url);
  await page.getByRole("link",{name:"お金",exact:true}).click();
  const household=page.locator(".household-distribution");
  const fixed=household.locator("details.allocation").filter({hasText:"固定費"}).first();
  await fixed.locator("summary").click();
  const reference=fixed.locator(".allocation-payment-reference");
  await reference.getByText("銀行引落の固定費",{exact:true}).waitFor();
  await reference.getByText("12,000 円",{exact:true}).waitFor();
  await reference.getByText("銀行引落総額 15,000 円（うち 合成iDeCo 3,000 円）",{exact:true}).waitFor();
  await reference.getByText("クレカ固定引落総額 13,000 円（うち 合成NISA 5,000 円）",{exact:true}).waitFor();
  await reference.getByText("クレカ引落の固定費",{exact:true}).waitFor();
  await fixed.getByText("20,000 円",{exact:true}).first().waitFor();
  const savings=household.locator("details.allocation").nth(3);
  await savings.locator("summary").click();
  await savings.getByText("最低現金貯金目標",{exact:true}).waitFor();
  await savings.getByText("6,000 円",{exact:true}).waitFor();
  await savings.locator("summary").getByText("14,000 円",{exact:true}).waitFor();
  await page.locator("#plan-period").selectOption("2000");
  await fixed.locator("summary").getByText("18,000 円",{exact:true}).waitFor();
  await fixed.getByText("完済による減額（支払先未確認）",{exact:true}).waitFor();
  await page.locator(".credit-scenario").first().getByText("+15,000 円",{exact:true}).waitFor();
  await page.locator(".credit-reduction-note").first().waitFor();
  const mismatched={...cashflow,id:crypto.randomUUID(),time:now+1000,
    card:[{label:"合成NISA",yen:4000},{label:"合成通信費",yen:8000}]};
  assert.equal((await send("/save",mismatched)).status,200);
  await page.reload();
  const mismatchFixed=page.locator(".household-distribution details.allocation").filter({hasText:"固定費"}).first();
  await mismatchFixed.locator("summary").click();
  await mismatchFixed.getByText("銀行・カード別の内訳は、引落明細と固定費合計が一致する場合に表示します。",{exact:true}).waitFor();
  assert.equal(await mismatchFixed.locator(".allocation-payment-reference").count(),0);
  const editor=household.locator(".money-plan-editor");
  await editor.locator("summary").click();
  await editor.locator('[name="year"]').fill("2032");
  await editor.locator('[name="annual-label"]').first().fill("合成年次費");
  await editor.locator('[name="annual-yen"]').first().fill("18000");
  await editor.locator('[name="fixed-label"]').first().fill("合成固定費改訂");
  await editor.locator('[name="fixed-yen"]').first().fill("21000");
  await editor.locator('[data-plan-add="fixed"]').click();
  assert.equal(await editor.locator('[name="fixed-label"]').count(),3);
  await editor.locator('[name="fixed-label"]').nth(2).fill("合成追加固定費");
  await editor.locator('[name="fixed-yen"]').nth(2).fill("2000");
  await editor.getByRole("button",{name:"家計配分を保存"}).click();
  await page.getByText("家計配分を保存しました。",{exact:true}).waitFor();
  const latestPlan=()=>send("/list",{}).then(response=>response.json()).then(list=>
    list.filter(row=>row.kind==="money-plan").sort((a,b)=>b.time-a.time)[0]);
  const editedPlan=await latestPlan();
  assert.equal(editedPlan.year,2032);
  assert.deepEqual(editedPlan.annual,[{label:"合成年次費",yen:18000}]);
  assert.deepEqual(editedPlan.fixed,[{label:"合成固定費改訂",yen:21000},{label:"合成追加固定費",yen:2000}]);
  await page.getByText("固定費・手取り見込みを編集",{exact:true}).click();
  await page.locator('#money-save-cashflow [name="income-from"]').fill("2032-02");
  await page.locator('#money-save-cashflow [name="income-yen"]').fill("56000");
  await page.getByRole("button",{name:"固定費・手取り見込みを保存"}).click();
  await page.getByText("固定費・手取り見込みを保存しました。",{exact:true}).waitFor();
  const syncedPlan=await latestPlan();
  assert.equal(syncedPlan.income,56000);
  assert.equal(syncedPlan.fromMonth,2);
  await page.setViewportSize({width:1200,height:900});
  const desktopEditor=page.locator(".money-plan-editor");
  await desktopEditor.locator("summary").click();
  assert.ok(await desktopEditor.evaluate(el=>el.scrollWidth<=el.clientWidth));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
});
