import { element, esc } from "./dom.js";
import { jstDate, validMoney } from "./model.js";
import type { CardDebit, MoneyCashflowInput, MoneyMonthInput, ViewContext } from "./types.js";

const sources = {
  bank: "銀行の引き落とし記録",
  "money-forward": "マネーフォワード",
  manual: "手元の確認資料",
};
const total = (cards: CardDebit[]) => cards.reduce((sum, { yen }) => sum + yen, 0);
const cardColors = [
  "#936142", "#46768a", "#547753", "#8b5679", "#ad7626",
  "#555984", "#a6534d", "#39766d", "#5c5148", "#6e6589",
  "#8b713e", "#556978",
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
    `<line class="money-marker money-marker-${key}" x1="0" x2="${plotWidth}" y1="${y(value)}" y2="${y(value)}"/>`).join("");
  const monthlyBars = sequence.map(({ data, amount }, i) => {
    const center = i * 50 + 25;
    if (amount === undefined) return `<line class="money-missing-mark" x1="${center - 5}" x2="${center + 5}" y1="${y(0) - 4}" y2="${y(0) - 4}"/>`;
    if (amount === 0) return `<circle class="money-zero-mark" cx="${center}" cy="${y(0) - 4}" r="3"/>`;
    let offset = 0;
    return data!.cards.slice().sort((a, b) => cardKey(a.card).localeCompare(cardKey(b.card))).map(({ card, yen: value }) => {
      offset += value;
      return value > 0 ? `<rect class="money-segment" x="${center - 13}" y="${y(offset)}" width="26" height="${plotBottom - y(value)}" fill="${colors.get(cardKey(card))}"/>` : "";
    }).join("");
  }).join("");
  const state = ({ data, amount }: MoneyMonth) =>
    !data ? "未取得" : data.status === "provisional" ? "未確定" : amount === 0 ? "0円" : "";
  const swatch = (key: string) => `<svg class="money-swatch" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
    <rect width="12" height="12" rx="2" fill="${colors.get(key)}"/></svg>`;
  return `<div class="money-chart">
    <h3>月ごとの引き落とし額</h3>
    <p class="dash-note">支払月までの12か月。月を選ぶとカード別の金額が表示されます。</p>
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
          <svg class="money-stack" viewBox="0 0 ${plotWidth} 196" preserveAspectRatio="none" aria-hidden="true">
            ${ticks.map((tick) => `<line class="money-gridline" x1="0" x2="${plotWidth}" y1="${y(tick)}" y2="${y(tick)}"/>`).join("")}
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
    <div id="money-chart-detail" aria-live="polite">${sequence.map(({ month, data, amount }) =>
      `<div data-money-detail="${month}" ${month === selected ? "" : "hidden"}>
        <p><strong>${month} ・ ${amount === undefined ? "未取得" : yen(amount)}</strong>
          ${data?.status === "provisional" ? "<small>未確定</small>" : ""}</p>
        ${data?.cards.length ? `<ul class="money-breakdown">${data.cards.map(({ card, yen: value }) =>
          `<li><span>${swatch(cardKey(card))}${esc(card)}</span><strong>${yen(value)}</strong></li>`).join("")}</ul>` : ""}
      </div>`).join("")}</div>
  </div>`;
}

function cashflowPanel(
  plan: MoneyCashflowInput | undefined,
  budget: { ideal: number | null; limit: number | null } | undefined,
) {
  const groups = [
    { key: "bank", title: "毎月の銀行引き落とし", items: plan?.bank ?? [] },
    { key: "card", title: "クレカ固定費", items: plan?.card ?? [] },
  ];
  const bankTotal = groups[0].items.reduce((sum, item) => sum + item.yen, 0);
  const cardTotal = groups[1].items.reduce((sum, item) => sum + item.yen, 0);
  const signedYen = (amount: number) => amount === 0 ? yen(0) : `${amount < 0 ? "−" : ""}${yen(Math.abs(amount))}`;
  const monthLabel = (month: string) => month.replace("-", "年") + "月";
  const scenario = (target: number | null | undefined) => target == null || !plan ? null : {
    variable: target - cardTotal,
    daily: Math.round((target - cardTotal) / 30),
    cash: plan.income.yen - bankTotal - target,
  };
  const ideal = scenario(budget?.ideal);
  const limit = scenario(budget?.limit);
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
    ${plan ? `
      ${groups.map(({ key, title, items }) => `<section class="money-cost-group">
        <h3>${title}</h3>
        <dl class="money-budget">${items.map(({ label, yen: value }) => `<div><dt>${esc(label)}</dt><dd>${yen(value)}</dd></div>`).join("")}
          <div class="money-cost-total"><dt>合計</dt><dd>${yen(key === "bank" ? bankTotal : cardTotal)}</dd></div>
        </dl>
      </section>`).join("")}
      <section class="money-cost-group">
        <h3>手取り見込み</h3>
        <dl class="money-budget">
          ${plan.overrides.slice().sort((a, b) => a.month.localeCompare(b.month)).map(({ month, yen: value }) =>
            `<div><dt>${monthLabel(month)}</dt><dd>${yen(value)}</dd></div>`).join("")}
          <div class="money-cost-total"><dt>${monthLabel(plan.income.from)}以降の通常月</dt><dd>${yen(plan.income.yen)}</dd></div>
        </dl>
      </section>
      <section class="money-cost-group">
        <h3>通常月の収支見込み</h3>
        <table class="money-scenarios">
          <thead><tr><th scope="col">項目</th><th scope="col">理想額</th><th scope="col">上限額</th></tr></thead>
          <tbody>${[
            ["クレカ変動費", "variable"], ["1日あたり（30日）", "daily"], ["現金貯蓄", "cash"],
          ].map(([label, key]) => {
            const metric = key as "variable" | "daily" | "cash";
            return `<tr><th scope="row">${label}</th><td>${ideal ? signedYen(ideal[metric]) : "—"}</td>
              <td>${limit ? signedYen(limit[metric]) : "—"}</td></tr>`;
          }).join("")}</tbody>
        </table>
        <p class="dash-note">現金貯蓄＝手取り−銀行固定費−クレカ総額</p>
      </section>` : ""}
    <details><summary>${plan ? "固定費・手取り見込みを編集" : "固定費・手取り見込みを設定"}</summary>
      <form id="money-save-cashflow">
        ${groups.map(({ key, title, items }) => fields(key, title, items)).join("")}
        <fieldset class="money-plan-fields"><legend>通常月の手取り見込み</legend>
          <div class="money-plan-row">
            <label>開始月<input name="income-from" type="month" pattern="[0-9]{4}-(0[1-9]|1[0-2])" required value="${plan?.income.from ?? ""}"></label>
            <label>手取り（円）${inputYen("income-yen", plan?.income.yen ?? null, true)}</label>
          </div>
        </fieldset>
        ${fields("overrides", "通常月と異なる手取り見込み", (plan?.overrides ?? []).map(({ month, yen }) => ({ label: month, yen })), true)}
        <button class="primary">固定費・手取り見込みを保存</button>
      </form>
    </details>
  </div>`;
}

export function createMoney({ rows, screen, save }: ViewContext) {
  let selected = "";

  function render(message = "") {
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
    const goal = history.find((row) => row.kind === "money-goal");
    const assets = history.filter((row) => row.kind === "money-assets")
      .sort((a, b) => b.checkedOn.localeCompare(a.checkedOn))[0];
    const latestMonth = [...monthly.keys()].sort().at(-1);
    const latest = latestMonth ? monthly.get(latestMonth) : undefined;
    const latestAmount = latest && total(latest.cards);
    const amount = snapshot && total(snapshot.cards);
    const compare = (target: number | null | undefined) => {
      if (target == null) return "未設定";
      if (latestAmount === undefined) return yen(target);
      const difference = target - latestAmount;
      return `${yen(target)} ・ ${difference === 0 ? "差なし" :
        `${yen(Math.abs(difference))}${difference < 0 ? "超過" : "下回る"}`}`;
    };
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
          <div><dt>現金</dt><dd><strong>${man(goal.cashMust)}万円</strong><small>MUST目安</small><strong>${man(goal.cashWant)}万円</strong><small>WANT</small></dd></div>
          <div><dt>月の積立目標</dt><dd>NISA ${yen(goal.nisaMonthly)}<br>iDeCo ${yen(goal.idecoMonthly)}</dd></div>
        </dl>` : "<p>目標はまだ登録されていません。</p>"}
      </section>
      <section class="card" aria-labelledby="money-asset-title">
        <h2 id="money-asset-title">資産</h2>
        ${assets ? `<p class="dash-note"><time datetime="${assets.checkedOn}">${assets.checkedOn}</time> 確認 ・ ${sources[assets.source]}</p>
        <dl class="money-budget money-metrics">
          <div><dt>総資産</dt><dd><strong>${yen(assets.total)}</strong>${goal ? `<small>MUST ${Math.round(assets.total / goal.assetMust * 100)}% ・ WANT ${Math.round(assets.total / goal.assetWant * 100)}%</small>` : ""}</dd></div>
          <div><dt>現金</dt><dd><strong>${yen(assets.cash)}</strong>${goal ? `<small>MUST目安 ${Math.round(assets.cash / goal.cashMust * 100)}% ・ WANT ${Math.round(assets.cash / goal.cashWant * 100)}%</small>` : ""}</dd></div>
          <div><dt>投資信託</dt><dd>${yen(assets.funds)}</dd></div>
          <div><dt>年金</dt><dd>${yen(assets.pension)}</dd></div>
        </dl>
        ${assets.cashPartialAsOf ? `<p class="dash-note">現金の一部は <time datetime="${assets.cashPartialAsOf}">${assets.cashPartialAsOf}</time> 時点の残高です。</p>` : ""}
        ` : "<p>資産の実績はまだ登録されていません。</p>"}
      </section>
      <section class="card" aria-labelledby="money-card-title">
        <h2 id="money-card-title">クレカ</h2>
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
      <section class="card" aria-labelledby="money-budget-title">
        <h2 id="money-budget-title">予算</h2>
        <p>${latestMonth ? `直近の記録 ${latestMonth} ・ ${yen(latestAmount!)}${latest?.status === "provisional" ? "（未確定）" : ""}` : "比較できる月の記録はありません。"}</p>
        <dl class="money-budget">
          <div><dt>月の理想額</dt><dd>${compare(budget?.ideal)}</dd></div>
          <div><dt>月の上限額</dt><dd>${compare(budget?.limit)}</dd></div>
        </dl>
        <details><summary>予算を編集</summary>
          <form id="money-save-budget">
            <div class="row">
              <label>理想額（円）${inputYen("ideal", budget?.ideal ?? null)}</label>
              <label>上限額（円）${inputYen("limit", budget?.limit ?? null)}</label>
            </div>
            <p class="dash-note">すべての月の比較に使います。空欄の項目は未設定になります。</p>
            <button class="primary">予算を保存</button>
          </form>
        </details>
        ${cashflowPanel(cashflow, budget)}
      </section>
      </div>
    </section>`);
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
    chart.onclick = (event) => {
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
  }

  async function submit(form: HTMLFormElement) {
    const fields = new FormData(form);
    const optionalYen = (name: string) => fields.get(name) === "" ? null : Number(fields.get(name));
    if (form.id === "money-save-budget") {
      const data = { kind: "money-budget" as const, ideal: optionalYen("ideal"), limit: optionalYen("limit") };
      if (!validMoney(data)) throw Error("円単位の整数を入力し、上限額は理想額以上にしてください。");
      await save(form, data);
      render("予算を保存しました。");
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
        income: { from: String(fields.get("income-from")), yen: Number(fields.get("income-yen")) },
        overrides: readItems("overrides").map(({ label, yen }) => ({ month: label, yen })),
      };
      if (!validMoney(data))
        throw Error("項目名または対象月と、整数円の金額を両方入力してください。重複する項目や月は一つにまとめてください。");
      await save(form, data);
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
