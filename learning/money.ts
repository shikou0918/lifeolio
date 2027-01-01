import { element, esc, view } from "./dom.js";
import { jstDate, validMoney } from "./model.js";
import type { MoneyPlanInput, CardDebit, MoneyAssetInput, MoneyCashflowInput, MoneyGoalInput, MoneyMonthInput, ViewContext } from "./types.js";

const sources = {
  bank: "銀行の引き落とし記録",
  "money-forward": "マネーフォワード",
  manual: "手元の確認資料",
};
const total = (items: { yen: number }[]) => items.reduce((sum, { yen }) => sum + yen, 0);
const cardColors = [
  "#6bc4a0", "#81b9ed", "#f5aa67", "#bfa2e8", "#eea0bc",
  "#78c5cf", "#e9cb63", "#a8c974", "#ed9186", "#a1a8e9",
  "#c9a28a", "#75cbaa",
];
const cardKey = (card: string) => card.normalize("NFKC").replace(/\s+/g, "").toLowerCase();

const currency = new Intl.NumberFormat("ja-JP");
const yen = (value: number) => `${currency.format(value)} 円`;
const inputYen = (name: string, value: number | null, required = false) =>
  `<input name="${name}" type="number" inputmode="numeric" min="0" max="999999999" step="1" value="${value ?? ""}" ${required ? "required" : ""}>`;

function cardFields(card: CardDebit | null) {
  return `<div class="money-card-fields">
    <label>カード名<input name="card" maxlength="50" value="${esc(card?.card ?? "")}" required></label>
    <label>引き落とし額（円）${inputYen("yen", card?.yen ?? null, true)}</label>
    <button type="button" data-money-remove aria-label="このカードの入力欄を削除">削除</button>
  </div>`;
}

type MoneyMonth = { month: string; data?: MoneyMonthInput; amount?: number };
const inMan = new Intl.NumberFormat("ja-JP", { maximumFractionDigits: 2 });
const man = (value: number) => inMan.format(value / 10000);

function monthlyChart(
  sequence: MoneyMonth[],
  monthly: ReadonlyMap<string, MoneyMonthInput>,
  budget: { ideal: number | null; limit: number | null } | undefined,
  selected: string,
) {
  const labels = new Map<string, string>();
  for (const { cards } of monthly.values()) {
    for (const { card } of cards) {
      if (!labels.has(cardKey(card))) labels.set(cardKey(card), card);
    }
  }
  const colors = new Map([...labels.keys()].sort().map((key, index) =>
    [key, cardColors[index % cardColors.length]]));
  const visibleKeys = new Set(sequence.flatMap(({ data }) =>
    data?.cards.map(({ card }) => cardKey(card)) ?? []));
  const limits = [
    { key: "ideal", label: "理想額", value: budget?.ideal },
    { key: "limit", label: "上限額", value: budget?.limit },
  ].flatMap(({ key, label, value }) => value == null ? [] : [{ key, label, value }]);
  const highest = Math.max(1, ...sequence.map(({ amount }) => amount ?? 0), ...limits.map(({ value }) => value));
  const interval = 10 ** Math.max(2, Math.floor(Math.log10(highest / 4)));
  const scale = Math.ceil(highest / (interval * 4)) * interval * 4;
  const plotBottom = 182;
  const y = (value: number) => plotBottom - value / scale * 166;
  const ticks = Array.from({ length: 5 }, (_, i) => scale * i / 4);
  const plotWidth = sequence.length * 50;
  const markers = limits.map(({ key, value }) =>
    `<line aria-hidden="true" class="money-marker money-marker-${key}" x1="0" x2="${plotWidth}" y1="${y(value)}" y2="${y(value)}"/>`).join("");
  const monthlyBars = sequence.map(({ month, data, amount }, i) => {
    const center = i * 50 + 25;
    if (amount === undefined) return `<line aria-hidden="true" class="money-missing-mark" x1="${center - 5}" x2="${center + 5}" y1="${y(0) - 4}" y2="${y(0) - 4}"/>`;
    if (amount === 0) return `<circle aria-hidden="true" class="money-zero-mark" cx="${center}" cy="${y(0) - 4}" r="3"/>`;
    let offset = 0;
    return data!.cards.slice().sort((a, b) => cardKey(a.card).localeCompare(cardKey(b.card))).map(({ card, yen: value }) => {
      offset += value;
      if (value === 0) return "";
      const status = data!.status === "provisional" ? " 未確定" : "";
      const label = `${month} ${card} ${yen(value)}${status}`;
      return `<rect class="money-segment" tabindex="0" role="button" aria-label="${esc(label)}"
        data-month="${month}" data-card="${esc(card)}" data-yen="${value}" data-status="${status.trim()}"
        x="${center - 13}" y="${y(offset)}" width="26" height="${plotBottom - y(value)}" fill="${colors.get(cardKey(card))}"/>`;
    }).join("");
  }).join("");
  const state = ({ data, amount }: MoneyMonth) =>
    !data ? "未取得" : data.status === "provisional" ? "未確定" : amount === 0 ? "0円" : "";
  const swatch = (key: string) => `<svg class="money-swatch" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
    <rect width="12" height="12" rx="2" fill="${colors.get(key)}"/></svg>`;
  return `<div class="money-chart">
    <h3>月ごとの引き落とし額</h3>
    <p class="dash-note">支払月までの12か月。棒の色にカーソルを合わせるかタップすると金額が表示されます。</p>
    ${visibleKeys.size || limits.length ? `<ul class="money-legend" aria-label="グラフの凡例">
      ${[...colors.keys()].filter((key) => visibleKeys.has(key)).map((key) =>
        `<li>${swatch(key)}${esc(labels.get(key))}</li>`).join("")}
      ${limits.map(({ key, label, value }) =>
        `<li><span class="money-key-line money-key-${key}" aria-hidden="true"></span>${label} ${yen(value)}</li>`).join("")}
    </ul>` : ""}
    <div class="money-plot-frame">
      <svg class="money-axis" viewBox="0 0 54 196" aria-hidden="true">
        <text x="50" y="11" text-anchor="end">万円</text>
        ${ticks.map((tick) => `<text x="50" y="${y(tick) + 4}" text-anchor="end">${man(tick)}</text>`).join("")}
      </svg>
      <div class="money-scroll" role="region" aria-label="月別グラフ、横にスクロールできます" tabindex="0">
        <div class="money-plot">
          <svg class="money-stack" viewBox="0 0 ${plotWidth} 196" preserveAspectRatio="none" role="group" aria-label="カード別の棒">
            ${ticks.map((tick) => `<line aria-hidden="true" class="money-gridline" x1="0" x2="${plotWidth}" y1="${y(tick)}" y2="${y(tick)}"/>`).join("")}
            ${monthlyBars}${markers}
          </svg>
          <div class="money-bars">
            ${sequence.map((item) => `<button type="button" data-money-bar="${item.month}" aria-controls="money-chart-detail"
              aria-pressed="${item.month === selected}" aria-label="${item.month} ${item.amount === undefined ? "" : yen(item.amount)} ${state(item)}">
              <time datetime="${item.month}">${item.month.slice(2).replace("-", "/")}</time>
              ${state(item) ? `<small>${state(item)}</small>` : ""}
            </button>`).join("")}
          </div>
        </div>
      </div>
    </div>
    <div class="money-tooltip" role="tooltip" hidden><small></small><span></span><strong></strong></div>
    <div id="money-chart-detail" aria-live="polite">${sequence.map(({ month, data, amount }) =>
      `<div data-money-detail="${month}" ${month === selected ? "" : "hidden"}>
        <p><strong>${month} ・ ${amount === undefined ? "未取得" : yen(amount)}</strong>
          ${data?.status === "provisional" ? "<small>未確定</small>" : ""}</p>
        ${data?.cards.length ? `<ul class="money-breakdown">${data.cards.map(({ card, yen: value }) =>
          `<li><span>${swatch(cardKey(card))}${esc(card)}</span><strong>${yen(value)}</strong></li>`).join("")}</ul>` : ""}
      </div>`).join("")}</div>
  </div>`;
}

const monthLabel = (month: string) => month.replace("-", "年") + "月";

const takeHome = (income: MoneyCashflowInput["income"]) => income.yen + (income.commuteYen ?? 0);

function cashflowPanel(plan: MoneyCashflowInput | undefined) {
  const groups = [
    { key: "bank", title: "銀行引落総額", items: plan?.bank ?? [] },
    { key: "card", title: "クレカ固定引落総額", items: plan?.card ?? [] },
  ];
  function fields(key: string, label: string, items: { label: string; yen: number }[], isMonth = false) {
    const count = Math.min(12, Math.max(isMonth ? 3 : 5, items.length + 1));
    return `<fieldset class="money-plan-fields"><legend>${label}</legend>
      ${Array.from({ length: count }, (_, i) => {
        const item = items[i];
        const field = isMonth
          ? `<input name="${key}-label" type="month" pattern="[0-9]{4}-(0[1-9]|1[0-2])" value="${esc(item?.label ?? "")}">`
          : `<input name="${key}-label" maxlength="50" value="${esc(item?.label ?? "")}">`;
        return `<div class="money-plan-row"><label>${isMonth ? "対象月" : "項目名"} ${i + 1}${field}</label>
          <label>金額 ${i + 1}（円）${inputYen(key + "-yen", item?.yen ?? null)}</label></div>`;
      }).join("")}
    </fieldset>`;
  }
  return `<div class="money-cashflow">
    ${plan ? `<details class="money-cashflow-summary"><summary>固定費・手取り見込みの明細</summary>
      ${groups.map(({ title, items }) => `<section class="money-cost-group">
        <h3>${title}</h3>
        <dl class="money-budget">${items.map(({ label, yen: value }) => `<div><dt>${esc(label)}</dt><dd>${yen(value)}</dd></div>`).join("")}
          <div class="money-cost-total"><dt>合計</dt><dd>${yen(total(items))}</dd></div>
        </dl>
      </section>`).join("")}
      <section class="money-cost-group">
        <h3>手取り見込み</h3>
        <dl class="money-budget">
          ${plan.overrides.slice().sort((a, b) => a.month.localeCompare(b.month)).map(({ month, yen: value }) =>
            `<div><dt>${monthLabel(month)}</dt><dd>${yen(value)}</dd></div>`).join("")}
          <div class="money-cost-total"><dt>${monthLabel(plan.income.from)}以降の通常月</dt><dd>${yen(takeHome(plan.income))}</dd></div>
          ${plan.income.commuteYen !== undefined ? `<div><dt>基本の手取り見込み</dt><dd>${yen(plan.income.yen)}</dd></div>
          <div><dt>通勤手当（仮・実額未確定）</dt><dd>${yen(plan.income.commuteYen)}</dd></div>` : ""}
        </dl>
      </section>
      </details>` : ""}
    <details><summary>${plan ? "固定費・手取り見込みを編集" : "固定費・手取り見込みを設定"}</summary>
      <form id="money-save-cashflow">
        ${groups.map(({ key, title, items }) => fields(key, title, items)).join("")}
        <fieldset class="money-plan-fields"><legend>通常月の手取り見込み</legend>
          <div class="money-plan-row">
            <label>開始月<input name="income-from" type="month" pattern="[0-9]{4}-(0[1-9]|1[0-2])" required value="${plan?.income.from ?? ""}"></label>
            <label>基本の手取り（円）${inputYen("income-yen", plan?.income.yen ?? null, true)}</label>
            <label>通勤手当の仮額（円）${inputYen("income-commute", plan?.income.commuteYen ?? null)}</label>
          </div>
        </fieldset>
        ${fields("overrides", "通常月と異なる手取り見込み", (plan?.overrides ?? []).map(({ month, yen }) => ({ label: month, yen })), true)}
        <button class="primary">固定費・手取り見込みを保存</button>
      </form>
    </details>
  </div>`;
}

function planItemRow(key: string, index: number, item?: { label: string; yen: number }) {
  return `<div class="money-plan-row plan-item-row" data-plan-row>
    <label>項目名<input name="${key}-label" maxlength="50" value="${esc(item?.label ?? "")}"></label>
    <label>金額（円）${inputYen(key + "-yen", item?.yen ?? null)}</label>
    <button type="button" data-plan-remove aria-label="項目${index + 1}を削除">削除</button>
  </div>`;
}

function planItemFields(key: string, legend: string, items: { label: string; yen: number }[]) {
  const count = Math.min(12, Math.max(1, items.length + 1));
  return `<fieldset class="money-plan-fields"><legend>${legend}</legend>
    <div class="money-plan-rows">${Array.from({length: count}, (_, index) => planItemRow(key, index, items[index])).join("")}</div>
    <button type="button" data-plan-add="${key}" ${count >= 12 ? "disabled" : ""}>＋項目を追加</button>
  </fieldset>`;
}

function goalContributions(goal: MoneyGoalInput) {
  if (goal.contributions) return goal.contributions;
  if (goal.nisaMonthly === undefined || goal.idecoMonthly === undefined) return [];
  return [
    { label: "NISA", yen: goal.nisaMonthly },
    { label: "iDeCo", yen: goal.idecoMonthly },
  ];
}

function moneyPlanEditor(plan: MoneyPlanInput | undefined, cashflow: MoneyCashflowInput | undefined) {
  const currentMonth = jstDate().slice(0, 7);
  const from = cashflow?.income.from ?? `${plan?.year ?? currentMonth.slice(0,4)}-${String(plan?.fromMonth ?? Number(currentMonth.slice(5,7))).padStart(2,"0")}`;
  const amount = cashflow ? takeHome(cashflow.income) : plan?.income ?? null;
  return `<details class="money-plan-editor"><summary>${plan ? "家計配分の項目を編集" : "家計配分を登録"}</summary>
    <form id="money-save-plan">
      <div class="money-plan-row">
        <label>予算の対象年<input name="year" type="number" min="1900" max="9999" required value="${plan?.year ?? currentMonth.slice(0,4)}"></label>
        ${!cashflow ? `<label>通常月の手取り見込み（円）${inputYen("income", amount, true)}</label>` : ""}
      </div>
      ${cashflow ? `<p class="dash-note">通常月の開始月と手取りは、銀行・カード引落と手取りの明細から反映しています。</p>` : `<label>通常月の開始月<input name="income-from" type="month" required value="${from}"></label>`}
      ${planItemFields("annual", "年間の特別費", plan?.annual ?? [])}
      ${planItemFields("fixed", "毎月の固定費", plan?.fixed ?? [])}
      ${planItemFields("variable", "毎月の生活費・変動費", plan?.variable ?? [])}
      ${planItemFields("saving", "毎月の貯蓄・投資", plan?.saving ?? [])}
      ${planItemFields("reductions", "完済後の固定費減額", plan?.reductions ?? [])}
      <p class="dash-note">項目を空欄にして保存すると現在の配分から外れます。過去の記録は履歴に残ります。</p>
      <button class="primary">家計配分を保存</button>
    </form>
  </details>`;
}

function goalEditor(goal: MoneyGoalInput | undefined, today: string) {
  return `<details><summary>${goal ? "目標を編集" : "目標を登録"}</summary>
    <form id="money-save-goal">
      <label>目標年<input name="year" type="number" min="1900" max="9999" required value="${goal?.year ?? today.slice(0, 4)}"></label>
      <div class="money-plan-row">
        <label>総資産 MUST（円）${inputYen("assetMust", goal?.assetMust ?? null, true)}</label>
        <label>総資産 WANT（円）${inputYen("assetWant", goal?.assetWant ?? null, true)}</label>
      </div>
      ${planItemFields("contributions", "月の積立目標", goal ? goalContributions(goal) : [])}
      <button class="primary">目標を保存</button>
    </form>
  </details>`;
}

function assetEditor(asset: MoneyAssetInput | undefined, today: string) {
  return `<details><summary>${asset ? "資産残高を編集" : "資産残高を登録"}</summary>
    <form id="money-save-assets">
      <div class="money-plan-row">
        <label>確認日<input name="checkedOn" type="date" required max="${today}" value="${asset?.checkedOn ?? today}"></label>
        <label>情報源<select name="source">${Object.entries(sources).map(([key, label]) =>
          `<option value="${key}" ${key === (asset?.source ?? "manual") ? "selected" : ""}>${label}</option>`).join("")}</select></label>
        <label>総資産（円）${inputYen("total", asset?.total ?? null, true)}</label>
        <label>現金残高（円）${inputYen("cash", asset?.cash ?? null, true)}</label>
        <label>投資信託（円）${inputYen("funds", asset?.funds ?? null, true)}</label>
        <label>年金（円）${inputYen("pension", asset?.pension ?? null, true)}</label>
      </div>
      <label>現金の一部が古い場合の残高日<input name="cashPartialAsOf" type="date" value="${asset?.cashPartialAsOf ?? ""}"></label>
      <button class="primary">資産残高を保存</button>
    </form>
  </details>`;
}

function creditBudgetEditor(budget: { ideal: number | null; limit: number | null } | undefined) {
  return `<details><summary>${budget ? "クレカ予算を編集" : "クレカ予算を設定"}</summary>
    <form id="money-save-budget">
      <div class="row">
        <label>理想額（円）${inputYen("ideal", budget?.ideal ?? null)}</label>
        <label>上限額（円）${inputYen("limit", budget?.limit ?? null)}</label>
      </div>
      <p class="dash-note">カードの支払い枠です。家計配分の固定費や生活費に重ねて加算しません。</p>
      <button class="primary">予算を保存</button>
    </form>
  </details>`;
}

const monthlySpecialReserve = (plan: MoneyPlanInput) => Math.ceil(total(plan.annual) / 12000) * 1000;
const isSavingsLine = (label: string) => /積立|貯蓄|貯金|投資|NISA|iDeCo/i.test(label);
const budgetKey = (label: string) => label.normalize("NFKC").replace(/\s+/g, "").toLowerCase();

function fixedPaymentSplit(plan: MoneyPlanInput | undefined, cashflow: MoneyCashflowInput | undefined) {
  if (!plan || !cashflow) return undefined;
  const paymentItems = [
    ...cashflow.bank.map(item => ({...item, method:"bank" as const})),
    ...cashflow.card.map(item => ({...item, method:"card" as const})),
  ];
  const investmentLines: typeof paymentItems = [];
  for (const saving of plan.saving) {
    const matches = paymentItems.filter(item => budgetKey(item.label) === budgetKey(saving.label));
    if (matches.length > 1) return undefined;
    if (matches.length === 1) {
      if (matches[0].yen !== saving.yen) return undefined;
      investmentLines.push(matches[0]);
    }
  }
  if (paymentItems.some(item => isSavingsLine(item.label) && !investmentLines.includes(item))) return undefined;
  const bankInvestmentLines = investmentLines.filter(item => item.method === "bank");
  const cardInvestmentLines = investmentLines.filter(item => item.method === "card");
  const bankInvestments = total(bankInvestmentLines);
  const cardInvestments = total(cardInvestmentLines);
  const bankFixed = total(cashflow.bank) - bankInvestments;
  const cardFixed = total(cashflow.card) - cardInvestments;
  if (bankFixed + cardFixed !== total(plan.fixed)) return undefined;
  return { bankFixed, cardFixed, bankTotal: total(cashflow.bank), cardTotal: total(cashflow.card), bankInvestmentLines, cardInvestmentLines };
}

function creditInvoiceForecast(
  plan: MoneyPlanInput | undefined,
  cashflow: MoneyCashflowInput | undefined,
  budget: { ideal: number | null; limit: number | null } | undefined,
  reduction = 0,
) {
  const complete = Boolean(plan && cashflow);
  const fixedItems = cashflow?.card ?? [];
  const livingItems = plan?.variable.filter(item => !isSavingsLine(item.label)) ?? [];
  const fixed = total(fixedItems);
  const living = total(livingItems);
  const specialReserve = plan ? monthlySpecialReserve(plan) : undefined;
  const monthlyBudget = complete && specialReserve !== undefined ? fixed + living + specialReserve : undefined;
  const comparison = (label: string, target: number | null | undefined, invoice: number | undefined) => {
    if (target == null) return { text: "未設定", state: "is-unknown" };
    if (invoice === undefined) return { text: "算出不可", state: "is-unknown" };
    const difference = target - invoice;
    const shortLabel = label === "理想額" ? "理想" : "上限";
    if (difference === 0) return { text: `${label}と一致`, state: "is-positive" };
    return difference > 0
      ? { text: `${shortLabel}まであと ${yen(difference)}`, state: "is-positive" }
      : { text: `${shortLabel}を ${yen(-difference)}超過`, state: "is-negative" };
  };
  const scenario = (label: string, amount: number | null | undefined) => {
    const monthlyRoom = comparison(label, amount, monthlyBudget);
    const cashIncrease = complete && plan && cashflow && amount != null
      ? plan.income - total(cashflow.bank) - amount
      : undefined;
    const cashState = cashIncrease === undefined ? "is-unknown" : cashIncrease >= 0 ? "is-positive" : "is-negative";
    const cashText = cashIncrease === undefined ? amount == null ? "未設定" : "算出不可"
      : cashIncrease >= 0 ? `+${yen(cashIncrease)}` : `−${yen(-cashIncrease)}`;
    return `<section class="credit-scenario" aria-label="クレカ${label}">
      <h4><span>クレカ予算</span><small>${label}</small><strong>${amount == null ? "未設定" : yen(amount)}</strong></h4>
      <dl>
        <div><dt>月予算から見た差</dt><dd class="${monthlyRoom.state}">${monthlyRoom.text}</dd></div>
        <div><dt>現金の増加見込み</dt><dd class="${cashState}">${cashText}</dd></div>
      </dl>
      ${reduction ? `<p class="credit-reduction-note">完済減額の支払先未確認のため、現金増加見込みに未反映</p>` : ""}
    </section>`;
  };
  const breakdown = (label: string, items: {label: string; yen: number}[], amount: number, tone: "term-fixed" | "term-living") => `
    <section class="credit-cost ${tone}"><h4>${label}<strong>${yen(amount)}</strong></h4>
      <dl>${items.length ? items.map(item => `<div><dt>${esc(item.label)}</dt><dd>${yen(item.yen)}</dd></div>`).join("") :
        "<div><dt>登録なし</dt><dd>0 円</dd></div>"}</dl></section>`;
  const missing = [!cashflow && "クレカ固定費", !plan && "生活費"].filter(Boolean).join("・");
  return `<section class="credit-forecast" aria-label="クレカ請求の見込み">
    <h3>クレカ請求の目安</h3>
    <div class="credit-invoice-total"><span>クレカ支出の目安（月予算）</span>
      <strong>${monthlyBudget === undefined ? "算出不可" : yen(monthlyBudget)}</strong></div>
    ${complete ? `<div class="credit-equation" role="group" aria-label="クレカ支出の目安の計算式">
      <div class="credit-equation-terms">
        <div class="credit-equation-term term-fixed"><span>クレカ固定費</span><strong>${yen(fixed)}</strong></div>
        <span class="credit-equation-operator" aria-hidden="true">＋</span>
        <div class="credit-equation-term term-living"><span>日常生活費</span><strong>${yen(living)}</strong></div>
        <span class="credit-equation-operator" aria-hidden="true">＋</span>
        <div class="credit-equation-term term-special"><span>特別費（月予算）</span><strong>${yen(specialReserve!)}</strong></div>
      </div>
      <div class="credit-equation-total"><span aria-hidden="true">＝</span><span>合計</span><strong>${yen(monthlyBudget!)}</strong></div>
    </div>` : ""}
    <div class="credit-scenarios">${scenario("理想額", budget?.ideal)}${scenario("上限額", budget?.limit)}</div>
    ${complete ? `<div class="credit-breakdowns">
      ${breakdown("クレカ固定費", fixedItems, fixed, "term-fixed")}
      ${breakdown("生活費（すべてカード払いとした概算）", livingItems, living, "term-living")}
      <section class="credit-cost term-special"><h4>特別費（月予算）<strong>${yen(specialReserve ?? 0)}</strong></h4>
        <small>年の特別費予算を月割りした目安</small></section>
    </div>` : `<p class="credit-unavailable">${missing}の設定が揃っていないため、請求見込みは算出しません。</p>`}
    <p class="dash-note">現金増加＝通常月の手取り − 銀行引落 − 各列のクレカ予算（他の現金払い・臨時支出がない場合）。</p>
  </section>`;
}

function planPanel(
  plan: MoneyPlanInput | undefined,
  cashflow: MoneyCashflowInput | undefined,
  budget: { ideal: number | null; limit: number | null } | undefined,
  reduction = 0,
) {
  const annual = total(plan?.annual ?? []);
  // Reserve enough whole ¥1,000 units each month to cover the annual budget.
  // The annual limit itself remains unchanged; the reserve is a planning aid.
  const average = plan ? monthlySpecialReserve(plan) : 0;
  const monthlyUnits = average / 1000;
  const annualItems = plan?.annual ?? [];
  const monthlyAnnual = annual > 0 ? annualItems.map((item, index) => {
    const exact = monthlyUnits * item.yen / annual;
    return { ...item, index, units: Math.floor(exact), remainder: exact - Math.floor(exact) };
  }) : annualItems.map((item, index) => ({ ...item, index, units: 0, remainder: 0 }));
  let unassigned = monthlyUnits - monthlyAnnual.reduce((sum, item) => sum + item.units, 0);
  for (const item of [...monthlyAnnual].sort((a, b) => b.remainder - a.remainder || a.index - b.index)) {
    if (unassigned <= 0) break;
    item.units++;
    unassigned--;
  }
  const monthlyAmounts = monthlyAnnual.map(item => item.units * 1000);
  const paymentSplit = fixedPaymentSplit(plan, cashflow);
  const fixed = total(plan?.fixed ?? []) - reduction;
  const living = total(plan?.variable ?? []);
  const saving = total(plan?.saving ?? []);
  const reserve = (plan?.income ?? 0) - fixed - living - average - saving;
  const group = (label: string, value: number, lines: { label: string; yen?: number }[], extra = "") =>
    `<details class="allocation">
      <summary>${label}<b>${yen(value)}</b></summary>
      ${extra}<dl>${lines.map(line => `<div><dt>${esc(line.label)}</dt>${line.yen === undefined ? "" : `<dd>${yen(line.yen)}</dd>`}</div>`).join("")}</dl>
    </details>`;
  const annualBreakdown = plan ? `<div class="allocation-special">
    <p class="allocation-special-title">${plan.year}年の特別費予算</p>
    <table class="special-budget-table">
      <thead><tr><th scope="col">項目</th><th scope="col">月予算</th><th scope="col">年上限</th></tr></thead>
      <tbody>${annualItems.map((item, index) => `<tr><th scope="row">${esc(item.label)}</th>
        <td>${currency.format(monthlyAmounts[index])}円</td><td>${currency.format(item.yen)}円</td></tr>`).join("")}</tbody>
      <tfoot><tr><th scope="row">合計</th>
        <td>${currency.format(monthlyAmounts.reduce((sum, amount) => sum + amount, 0))}円</td><td>${currency.format(annual)}円</td></tr></tfoot>
    </table>
    <p class="dash-note">月予算は年額を月割りした目安で、毎月の実際の請求額を保証しません。</p>
  </div>` : "";
  return `<div class="household-grid">
    <section class="household-pane household-distribution" aria-label="手取りの配分">
      <h3>手取りの配分</h3>
      ${plan ? `<div class="plan-figure"><strong>${yen(plan.income)}</strong><span>${plan.fromMonth}月以降・交通費を除く</span></div>
      ${plan.reductions.length ? `<select aria-label="支払い状況別の予算" id="plan-period">
        <option value="0">通常月（分割払い中）</option>
        ${plan.reductions.map(line => `<option value="${line.yen}" ${reduction === line.yen ? "selected" : ""}>${esc(line.label)}</option>`).join("")}
      </select>` : ""}
      ${group("固定費",fixed,[
        ...plan.fixed,
        ...(reduction ? [{label:"完済による減額（支払先未確認）",yen:-reduction}] : []),
        ...(!paymentSplit ? [{label:"銀行・カード別の内訳は、引落明細と固定費合計が一致する場合に表示します"}] : []),
      ],paymentSplit ? `<section class="allocation-payment-reference" aria-label="支払方法別の固定費確認">
        <h4>支払方法別の固定費小計</h4>
        <div><b>銀行引落の固定費</b><strong>${yen(paymentSplit.bankFixed)}</strong>
          <small>銀行引落総額 ${yen(paymentSplit.bankTotal)}${paymentSplit.bankInvestmentLines.length ? `（うち ${paymentSplit.bankInvestmentLines.map(line => `${esc(line.label)} ${yen(line.yen)}`).join("・")}）` : ""}</small></div>
        <div><b>クレカ引落の固定費</b><strong>${yen(paymentSplit.cardFixed)}</strong>
          <small>クレカ固定引落総額 ${yen(paymentSplit.cardTotal)}${paymentSplit.cardInvestmentLines.length ? `（うち ${paymentSplit.cardInvestmentLines.map(line => `${esc(line.label)} ${yen(line.yen)}`).join("・")}）` : ""}</small></div>
        <p>投資分は貯蓄・投資に計上し、固定費小計には含めていません。</p>
      </section>` : "<p class=\"allocation-split-note\">銀行・カード別の内訳は、引落明細と固定費合計が一致する場合に表示します。</p>")}
      ${group("生活費（変動費）",living,plan.variable)}
      <details class="allocation">
        <summary>特別費（月予算）<b>${yen(average)}</b></summary>
        ${annualBreakdown}
      </details>
      ${group("貯蓄・投資",saving,plan.saving.map(line => ({
        ...line,
        label: /現金.*(?:貯金|貯蓄)|(?:貯金|貯蓄).*現金/.test(line.label) ? "最低現金貯金目標" : line.label,
      })))}
      <div class="plan-reserve" role="status"><span>${reserve < 0 ? "予算超過" : "予備費"}</span><strong>${yen(Math.abs(reserve))}</strong></div>
      <p class="dash-note">各項目を開くと、毎月の内訳が見られます。</p>
      <p class="plan-target">${plan.fromMonth}〜12月の貯蓄・投資目標 <b>${yen(saving * (13-plan.fromMonth))}</b></p>` :
        `<p class="credit-unavailable">家計配分が未登録です。固定費・手取り見込みを設定すると、配分を表示できます。</p>`}
      ${cashflowPanel(cashflow)}
      ${moneyPlanEditor(plan, cashflow)}
    </section>
    <section class="household-pane household-credit" aria-label="クレカ請求見込み">
      ${creditBudgetEditor(budget)}
      ${creditInvoiceForecast(plan, cashflow, budget, reduction)}
    </section>
  </div>`;
}

export function createMoney({ rows, screen, save }: ViewContext) {
  let selected = "";

  let activeTooltip: { segment: SVGRectElement; box: HTMLElement } | undefined;
  const segmentAt = (target: EventTarget | null) =>
    target instanceof SVGRectElement && target.classList.contains("money-segment") ? target : null;

  function closeTooltip() {
    if (!activeTooltip) return;
    activeTooltip.box.hidden = true;
    activeTooltip = undefined;
  }

  function showTooltip(segment: SVGRectElement, box: HTMLElement) {
    if (activeTooltip?.segment === segment) return;
    closeTooltip();
    activeTooltip = { segment, box };
    box.querySelector("small")!.textContent = [segment.dataset.month, segment.dataset.status].filter(Boolean).join(" ・ ");
    box.querySelector("span")!.textContent = segment.dataset.card ?? "";
    box.querySelector("strong")!.textContent = yen(Number(segment.dataset.yen));
    box.hidden = false;
    positionTooltip();
  }

  function positionTooltip() {
    if (!activeTooltip) return;
    const { segment, box } = activeTooltip;
    const scroller = segment.closest(".money-scroll");
    if (!segment.isConnected || !scroller) return closeTooltip();
    const clip = scroller.getBoundingClientRect();
    const anchor = segment.getBoundingClientRect();
    const bubble = box.getBoundingClientRect();
    const gap = 8;
    const viewportWidth = document.documentElement.clientWidth;
    const viewportHeight = document.documentElement.clientHeight;
    const visibleLeft = Math.max(anchor.left, clip.left, 0);
    const visibleRight = Math.min(anchor.right, clip.right, viewportWidth);
    if (visibleLeft >= visibleRight || anchor.bottom < 0 || anchor.top > viewportHeight) return closeTooltip();
    const left = (visibleLeft + visibleRight - bubble.width) / 2;
    const above = anchor.top - bubble.height - gap;
    const top = above >= gap ? above : anchor.bottom + gap;
    box.style.left = `${Math.max(gap, Math.min(left, viewportWidth - bubble.width - gap))}px`;
    box.style.top = `${Math.max(gap, Math.min(top, viewportHeight - bubble.height - gap))}px`;
  }

  document.addEventListener("pointerdown", (event) => {
    if (!segmentAt(event.target)) closeTooltip();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && activeTooltip) {
      event.preventDefault();
      closeTooltip();
    }
  });
  document.addEventListener("scroll", positionTooltip, { capture: true, passive: true });
  window.addEventListener("resize", positionTooltip);

  function render(message = "") {
    closeTooltip();
    const today = jstDate();
    const current = today.slice(0, 7);
    selected ||= current;
    const history = rows().slice().sort((a, b) => b.time - a.time || b.id.localeCompare(a.id));
    const monthly = new Map<string, MoneyMonthInput>();
    for (const row of history) {
      if (row.kind === "money-month" && !monthly.has(row.month)) monthly.set(row.month, row);
    }
    const snapshot = monthly.get(selected);
    const budget = history.find((row) => row.kind === "money-budget");
    const cashflow = history.find((row) => row.kind === "money-cashflow");
    const selectedDate = new Date(selected + "-01T00:00:00Z");
    const sequence = Array.from({ length: 12 }, (_, offset) => {
      const date = new Date(selectedDate);
      date.setUTCMonth(date.getUTCMonth() - offset);
      const month = date.toISOString().slice(0, 7);
      const data = monthly.get(month);
      return { month, data, amount: data && total(data.cards) };
    }).reverse();
    const plan = history.find(row => row.kind === "money-plan");
    const goal = history.find((row) => row.kind === "money-goal");
    const assets = history.filter((row) => row.kind === "money-assets")
      .sort((a, b) => b.checkedOn.localeCompare(a.checkedOn))[0];
    const amount = snapshot && total(snapshot.cards);
    const status = (record: MoneyMonthInput) => record.status === "confirmed" ? "確定" : "未確定";
    screen(`<section class="money-view">
      <a class="back" href="#shelf">← 学習の本棚</a>
      <h1>お金</h1>
      <p class="money-message" role="status">${esc(message)}</p>
      <div class="money-dashboard">
      <section class="card" aria-labelledby="money-goal-title">
        <h2 id="money-goal-title">目標${goal ? ` ・ ${goal.year}年` : ""}</h2>
        ${goal ? `<dl class="money-budget money-metrics">
          <div><dt>総資産</dt><dd><strong>${man(goal.assetMust)}万円</strong><small>MUST</small><strong>${man(goal.assetWant)}万円</strong><small>WANT</small></dd></div>
          <div><dt>月の積立目標</dt><dd>${goalContributions(goal).length
            ? goalContributions(goal).map(item => `${esc(item.label)} ${yen(item.yen)}`).join("<br>")
            : "未設定"}</dd></div>
        </dl>` : "<p>目標はまだ登録されていません。</p>"}
        ${goalEditor(goal, today)}
      </section>
      <section class="card" aria-labelledby="money-asset-title">
        <h2 id="money-asset-title">資産残高</h2>
        ${assets ? `<p class="dash-note"><time datetime="${assets.checkedOn}">${assets.checkedOn}</time> 確認 ・ ${sources[assets.source]}</p>
        <dl class="money-budget money-metrics">
          <div><dt>総資産</dt><dd><strong>${yen(assets.total)}</strong>${goal ? `<small>MUST ${Math.round(assets.total / goal.assetMust * 100)}% ・ WANT ${Math.round(assets.total / goal.assetWant * 100)}%</small>` : ""}</dd></div>
          <div><dt>現金</dt><dd><strong>${yen(assets.cash)}</strong></dd></div>
          <div><dt>投資信託</dt><dd>${yen(assets.funds)}</dd></div>
          <div><dt>年金</dt><dd>${yen(assets.pension)}</dd></div>
        </dl>
        ${assets.cashPartialAsOf ? `<p class="dash-note">現金の一部は <time datetime="${assets.cashPartialAsOf}">${assets.cashPartialAsOf}</time> 時点の残高です。</p>` : ""}
        ` : "<p>資産の実績はまだ登録されていません。</p>"}
        ${assetEditor(assets, today)}
      </section>
      <section class="card household-panel" aria-labelledby="money-budget-title">
        <h2 id="money-budget-title">毎月の家計配分</h2>
        ${planPanel(plan, cashflow, budget)}
      </section>
      <section class="card credit-history" aria-labelledby="money-card-title">
        <h2 id="money-card-title">クレカ引き落とし実績</h2>
        <p class="dash-note">銀行の支払日で集計。オリコなどの別枠固定支払いと購入明細は対象外です。</p>
        <label>支払月<input id="money-month" type="month" pattern="[0-9]{4}-(0[1-9]|1[0-2])" required min="1900-01" max="${current}" value="${selected}"></label>
        <h2>${selected.replace("-", "年")}月の合計</h2>
        <p class="dash-total">${amount === undefined ? "未取得" : yen(amount)}</p>
        <p>${snapshot ? `${status(snapshot)} ・ ${sources[snapshot.source]} ・ ${snapshot.checkedOn} 確認` :
          selected === current ? "当月は未確定です。" : "この月の記録はまだありません。"}</p>
        ${snapshot?.cards.length ? `<ul class="money-breakdown">${snapshot.cards.map(({ card, yen: value }) =>
          `<li><span>${esc(card)}</span><strong>${yen(value)}</strong></li>`).join("")}</ul>` : ""}
        ${monthlyChart(sequence, monthly, budget, selected)}
        <details id="money-edit">
          <summary>${snapshot ? "この月の記録を訂正" : "この月の記録を入力"}</summary>
          <form id="money-save-month">
            <div class="row">
              <label>情報源<select name="source">${Object.entries(sources).map(([key, label]) =>
                `<option value="${key}" ${key === (snapshot?.source ?? "manual") ? "selected" : ""}>${label}</option>`).join("")}</select></label>
              <label>確認日<input name="checkedOn" type="date" required min="${selected}-01" max="${today}" value="${snapshot?.checkedOn ?? today}"></label>
            </div>
            <label>確定状況<select name="status">
              <option value="provisional">未確定（一部確認・当月）</option>
              ${selected < current ? `<option value="confirmed" ${snapshot?.status === "confirmed" ? "selected" : ""}>確定（対象をすべて確認済み）</option>` : ""}
            </select></label>
            <p class="dash-note">対象のカードをすべて入力してください。引き落としがない月は、確定を選び、カード欄を空にして保存できます。</p>
            <div id="money-card-fields">${(snapshot?.cards ?? [null]).map(cardFields).join("")}</div>
            <div class="row">
              <button type="button" data-money-add>＋ カードを追加</button>
              <button class="primary">月の記録を保存</button>
            </div>
          </form>
        </details>
      </section>
      </div>
    </section>`);
    if (plan) {
      const panel = element(".household-grid");
      panel.onchange = event => {
        const select = event.target;
        if (!(select instanceof HTMLSelectElement)) return;
        const expanded = [...panel.querySelectorAll("details")].map(item => item.open);
        const template = document.createElement("template");
        template.innerHTML = planPanel(plan, cashflow, budget, Number(select.value));
        panel.replaceChildren(...template.content.firstElementChild!.children);
        panel.querySelectorAll("details").forEach((item, i) => item.open = expanded[i]);
        element("#plan-period").focus({preventScroll:true});
      };
    }
    const month = element<HTMLInputElement>("#money-month");
    month.onchange = () => {
      if (month.reportValidity() && /^\d{4}-(0[1-9]|1[0-2])$/.test(month.value) &&
          month.value >= "1900-01" && month.value <= current) {
        selected = month.value;
        render();
        element("#money-month").focus();
      }
    };
    const chart = element(".money-chart");
    const scroller = element(".money-scroll");
    scroller.scrollLeft = scroller.scrollWidth;
    const plot = chart.querySelector<SVGSVGElement>(".money-stack")!;
    const tooltip = element(".money-tooltip");
    plot.onpointerover = (event) => {
      const segment = segmentAt(event.target);
      if (segment && event.pointerType !== "touch") showTooltip(segment, tooltip);
    };
    plot.onpointerout = (event) => {
      if (segmentAt(event.target) === activeTooltip?.segment && event.pointerType !== "touch") closeTooltip();
    };
    plot.addEventListener("focusin", (event) => {
      const segment = segmentAt(event.target);
      if (segment) showTooltip(segment, tooltip);
    });
    plot.addEventListener("focusout", () => closeTooltip());
    chart.addEventListener("keydown", (event) => {
      const segment = segmentAt(event.target);
      if (segment && (event.key === "Enter" || event.key === " ")) {
        event.preventDefault();
        showTooltip(segment, tooltip);
      }
    });
    chart.onclick = (event) => {
      const segment = segmentAt(event.target);
      if (segment) {
        event.stopPropagation();
        showTooltip(segment, tooltip);
        return;
      }
      closeTooltip();
      const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>("[data-money-bar]") : null;
      if (!button) return;
      event.stopPropagation();
      chart.querySelectorAll<HTMLButtonElement>("[data-money-bar]").forEach((item) =>
        item.setAttribute("aria-pressed", String(item === button)));
      chart.querySelectorAll<HTMLElement>("[data-money-detail]").forEach((item) => {
        item.hidden = item.dataset.moneyDetail !== button.dataset.moneyBar;
      });
    };
    const form = element("#money-save-month");
    form.onclick = (event) => {
      if (!(event.target instanceof Element)) return;
      const button = event.target.closest("button[data-money-add], button[data-money-remove]");
      if (!button) return;
      event.stopPropagation();
      const fields = element("#money-card-fields");
      if (button.hasAttribute("data-money-remove")) {
        const row = button.closest(".money-card-fields");
        const next = row?.nextElementSibling ?? row?.previousElementSibling;
        row?.remove();
        (next?.querySelector<HTMLInputElement>("input") ?? element<HTMLElement>("[data-money-add]")).focus();
      } else if (fields.children.length < 30) {
        fields.insertAdjacentHTML("beforeend", cardFields(null));
        fields.lastElementChild?.querySelector("input")?.focus();
      }
      element<HTMLButtonElement>("[data-money-add]").disabled = fields.children.length >= 30;
    };
    element<HTMLButtonElement>("[data-money-add]").disabled = (snapshot?.cards.length ?? 0) >= 30;
    for (const editableForm of view.querySelectorAll<HTMLFormElement>("#money-save-plan, #money-save-goal")) {
      editableForm.onclick = event => {
        if (!(event.target instanceof Element)) return;
        const button = event.target.closest<HTMLButtonElement>("button[data-plan-add], button[data-plan-remove]");
        if (!button) return;
        event.stopPropagation();
        const fieldset = button.closest("fieldset");
        const rows = fieldset?.querySelector(".money-plan-rows");
        if (!fieldset || !rows) return;
        if (button.hasAttribute("data-plan-remove")) {
          const row = button.closest("[data-plan-row]");
          const next = row?.nextElementSibling ?? row?.previousElementSibling;
          row?.remove();
          (next?.querySelector<HTMLInputElement>("input") ?? fieldset.querySelector<HTMLButtonElement>("[data-plan-add]")!).focus();
        } else if (rows.children.length < 12) {
          rows.insertAdjacentHTML("beforeend", planItemRow(button.dataset.planAdd!, rows.children.length));
          rows.lastElementChild?.querySelector<HTMLInputElement>("input")?.focus();
        }
        const addButton = fieldset.querySelector<HTMLButtonElement>("[data-plan-add]");
        if (addButton) addButton.disabled = rows.children.length >= 12;
      };
    }
  }

  async function submit(form: HTMLFormElement) {
    const fields = new FormData(form);
    const optionalYen = (name: string) => fields.get(name) === "" ? null : Number(fields.get(name));
    const amount = (name: string) => Number(fields.get(name));
    if (form.id === "money-save-goal") {
      const contributionLabels = fields.getAll("contributions-label");
      const contributionAmounts = fields.getAll("contributions-yen");
      const contributions = contributionLabels.flatMap((raw, index) => {
        const label = String(raw).trim();
        const value = contributionAmounts[index];
        if (!label && value === "") return [];
        return [{ label, yen: value === "" ? NaN : Number(value) }];
      });
      const data: MoneyGoalInput = {
        kind: "money-goal", year: amount("year"),
        assetMust: amount("assetMust"), assetWant: amount("assetWant"),
        contributions,
      };
      if (!validMoney(data)) throw Error("総資産MUSTは1円以上、WANTはMUST以上で入力してください。積立目標は項目名と整数円で入力してください。");
      await save(form, data);
      render("目標を保存しました。");
      return;
    }
    if (form.id === "money-save-assets") {
      const data: MoneyAssetInput = {
        kind: "money-assets", checkedOn: String(fields.get("checkedOn")),
        source: fields.get("source") as MoneyAssetInput["source"],
        total: amount("total"), cash: amount("cash"), funds: amount("funds"), pension: amount("pension"),
        cashPartialAsOf: String(fields.get("cashPartialAsOf") || "") || undefined,
      };
      if (!validMoney(data)) throw Error("確認日と内訳を確認してください。内訳の合計は総資産以下で入力してください。");
      await save(form, data);
      render("資産残高を保存しました。");
      return;
    }
    if (form.id === "money-save-budget") {
      const data = { kind: "money-budget" as const, ideal: optionalYen("ideal"), limit: optionalYen("limit") };
      if (!validMoney(data)) throw Error("円単位の整数を入力し、上限額は理想額以上にしてください。");
      await save(form, data);
      render("予算を保存しました。");
      return;
    }
    if (form.id === "money-save-plan") {
      const latestCashflow = rows().filter(row => row.kind === "money-cashflow")
        .sort((a,b) => b.time - a.time || b.id.localeCompare(a.id))[0];
      const readCosts = (key: string) => {
        const labels = fields.getAll(key + "-label");
        const amounts = fields.getAll(key + "-yen");
        return labels.flatMap((raw, index) => {
          const label = String(raw).trim();
          const value = amounts[index];
          if (!label && value === "") return [];
          return [{label, yen: value === "" ? NaN : Number(value)}];
        });
      };
      const from = latestCashflow?.income.from ?? String(fields.get("income-from"));
      const data: MoneyPlanInput = {
        kind: "money-plan", year: amount("year"),
        fromMonth: Number(from.slice(5,7)),
        income: latestCashflow ? takeHome(latestCashflow.income) : amount("income"),
        annual: readCosts("annual"), fixed: readCosts("fixed"), variable: readCosts("variable"),
        saving: readCosts("saving"), reductions: readCosts("reductions"),
      };
      if (!validMoney(data)) throw Error("各項目は名前と整数円をセットで入力してください。重複名、対象年、完済後の減額も確認してください。");
      await save(form, data);
      render("家計配分を保存しました。");
      return;
    }
    if (form.id === "money-save-cashflow") {
      function readItems(key: string) {
        const amounts = fields.getAll(key + "-yen");
        return fields.getAll(key + "-label").flatMap((raw, i) => {
          const label = String(raw).trim();
          const amount = amounts[i];
          if (label === "" && amount === "") return [];
          return [{ label, yen: amount === "" ? NaN : Number(amount) }];
        });
      }
      const data: MoneyCashflowInput = {
        kind: "money-cashflow", bank: readItems("bank"), card: readItems("card"),
        income: {
          from: String(fields.get("income-from")),
          yen: Number(fields.get("income-yen")),
          commuteYen: optionalYen("income-commute") ?? undefined,
        },
        overrides: readItems("overrides").map(({ label, yen }) => ({ month: label, yen })),
      };
      if (!validMoney(data))
        throw Error("項目名または対象月と、整数円の金額を両方入力してください。重複する項目や月は一つにまとめてください。");
      await save(form, data);
      const currentPlan = rows().filter(row => row.kind === "money-plan")
        .sort((a,b) => b.time - a.time || b.id.localeCompare(a.id))[0];
      if (currentPlan) {
        const syncedIncome = takeHome(data.income);
        const syncedMonth = Number(data.income.from.slice(5,7));
        if (currentPlan.income !== syncedIncome || currentPlan.fromMonth !== syncedMonth) {
          await save(form, {...currentPlan, income: syncedIncome, fromMonth: syncedMonth});
        }
      }
      render("固定費・手取り見込みを保存しました。");
      return;
    }
    const cards = fields.getAll("card").map((card, i) => ({
      card: String(card).trim(), yen: Number(fields.getAll("yen")[i]),
    }));
    const data: MoneyMonthInput = {
      kind: "money-month", month: selected, cards,
      checkedOn: String(fields.get("checkedOn")),
      source: fields.get("source") as MoneyMonthInput["source"],
      status: fields.get("status") as MoneyMonthInput["status"],
    };
    if (!validMoney(data))
      throw Error("カード名の重複、別枠の支払い、金額と確認日を確認してください。確定には翌月以降の確認日が必要です。");
    await save(form, data);
    render("月の記録を保存しました。");
  }

  return { render, submit };
}
