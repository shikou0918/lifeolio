import { element, esc } from "./dom.js";
import { jstDate, validMoney } from "./model.js";
import type { CardDebit, MoneyMonthInput, ViewContext } from "./types.js";

const sources = {
  bank: "銀行の引き落とし記録",
  "money-forward": "マネーフォワード",
  manual: "手元の確認資料",
};
const total = (cards: CardDebit[]) => cards.reduce((sum, { yen }) => sum + yen, 0);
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
    const selectedDate = new Date(selected + "-01T00:00:00Z");
    const sequence = Array.from({ length: 12 }, (_, offset) => {
      const date = new Date(selectedDate);
      date.setUTCMonth(date.getUTCMonth() - offset);
      const month = date.toISOString().slice(0, 7);
      const data = monthly.get(month);
      return { month, data, amount: data && total(data.cards) };
    });
    const scale = Math.max(1, ...sequence.map(({ amount }) => amount ?? 0));
    const amount = snapshot && total(snapshot.cards);
    const compare = (target: number | null | undefined) => {
      if (target == null) return "未設定";
      if (amount === undefined) return yen(target);
      const difference = target - amount;
      return `${yen(target)} ・ ${difference === 0 ? "差なし" :
        `${yen(Math.abs(difference))}${difference < 0 ? "超過" : "下回る"}`}`;
    };
    const status = (record: MoneyMonthInput) => record.status === "confirmed" ? "確定" : "未確定";
    screen(`<section class="money-view">
      <a class="back" href="#shelf">← 学習の本棚</a>
      <h1>クレジットカードの引き落とし</h1>
      <p>銀行の支払日が属する月で集計します。オリコなどの別枠固定支払いと購入明細は対象外です。</p>
      <p class="money-message" role="status">${esc(message)}</p>
      <section class="card">
        <label>支払月<input id="money-month" type="month" pattern="[0-9]{4}-(0[1-9]|1[0-2])" required min="1900-01" max="${current}" value="${selected}"></label>
        <h2>${selected.replace("-", "年")}月の合計</h2>
        <p class="dash-total">${amount === undefined ? "未取得" : yen(amount)}</p>
        <p>${snapshot ? `${status(snapshot)} ・ ${sources[snapshot.source]} ・ ${snapshot.checkedOn} 確認` :
          selected === current ? "当月は未確定です。" : "この月の記録はまだありません。"}</p>
        ${snapshot?.cards.length ? `<ul class="money-breakdown">${snapshot.cards.map(({ card, yen: value }) =>
          `<li><span>${esc(card)}</span><strong>${yen(value)}</strong></li>`).join("")}</ul>` : ""}
        <dl class="money-budget">
          <div><dt>月の理想額</dt><dd>${compare(budget?.ideal)}</dd></div>
          <div><dt>月の上限額</dt><dd>${compare(budget?.limit)}</dd></div>
        </dl>
        ${snapshot?.status === "provisional" ? '<p class="dash-note">予算との差は、確認できた金額での暫定値です。</p>' : ""}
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
      </section>
      <section class="card">
        <h2>月ごとの引き落とし額</h2>
        <p class="dash-note">選んだ支払月までの12か月。未確定額はその時点で確認できた合計です。</p>
        <ol class="dash-bars money-bars">${sequence.map(({ month, data, amount }) =>
          `<li class="dash-bucket">
            <time datetime="${month}">${month}</time>
            ${data ? `<progress aria-hidden="true" max="${scale}" value="${amount}"></progress>
              <span><strong>${yen(amount!)}</strong>${data.status === "provisional" ? "<small>未確定</small>" : ""}</span>` :
              '<span class="dash-no-record"></span><small>未取得</small>'}
          </li>`).join("")}</ol>
      </section>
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
