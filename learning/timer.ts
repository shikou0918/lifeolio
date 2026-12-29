import { api, saveEntry } from "./api.js";
import { element, esc } from "./dom.js";
import { day, sessionTotals } from "./model.js";
import type { ActiveTimer, Entry, TimerSnapshot } from "./types.js";

const clock = (seconds: number) => {
  const n = Math.max(0, Math.floor(seconds));
  return [Math.floor(n / 3600), Math.floor(n / 60) % 60, n % 60]
    .map(x => String(x).padStart(2, "0")).join(":");
};
const duration = (seconds: number) =>
  (seconds >= 3600 ? Math.floor(seconds / 3600) + "時間" : "") +
  (Math.floor(seconds / 60) % 60) + "分" + (seconds % 60 ? seconds % 60 + "秒" : "");
const dateString = () => new Date(day(Date.now()) * 86400000).toISOString().slice(0, 10);

export function createTimer({ rows, reloadRows }: { rows: () => Entry[]; reloadRows: () => Promise<void> }) {
  const bar = element("#timer-bar");
  let enabled = false;
  let ready = false;
  let busy = false;
  let polling = false;
  let mutation = 0;
  let active: ActiveTimer | null = null;
  let serverNow = 0, receivedAt = 0;
  let message = "";
  let cachedState = "";
  const elapsed = () => active ? (active.elapsedMs + (active.startedAt === null ? 0 :
    Math.max(0, serverNow + performance.now() - receivedAt - active.startedAt))) / 1000 : 0;
  const manualForm = (bookId: string | null) => `<details class="timer-manual"><summary>時間を後から記録</summary>
    <form data-manual-session data-book-id="${esc(bookId ?? "")}"><div class="row">
    <label>日付<input type="date" name="date" required value="${dateString()}" max="${dateString()}"></label>
    <label>学習時間（分）<input name="manualMinutes" type="number" inputmode="numeric" min="1" max="1440" required placeholder="15"></label>
    </div><button type="submit">記録する</button></form></details>`;
  function tick() {
    const output = bar.querySelector("output");
    if (output) output.textContent = clock(elapsed());
  }
  function render(force = false) {
    if (!enabled) return;
    // On a book page, avoid displaying two idle timers. A running timer
    // remains visible on every screen.
    const panels = document.querySelectorAll<HTMLElement>("[data-book-timer]");
    bar.hidden = !active && (panels.length > 0 || (!!document.querySelector(".reading-roadmap") && !message));
    const signature = JSON.stringify([ready, active?.id, active?.revision, busy, message, bar.hidden]);
    if (signature !== cachedState || force) {
      cachedState = signature;
      // Keep hand-entered dates/minutes intact while the other device polls.
      const priorForm = bar.querySelector(".timer-manual");
      bar.innerHTML = `<div class="timer-head"><div><small class="tag">STUDY TIMER</small>
        <strong>${active ? esc(active.bookTitle) : "学習タイマー"}</strong></div>
        <output aria-label="計測時間">${clock(elapsed())}</output></div>
        <div class="timer-buttons">${active ?
          `<button data-timer-action="${active.startedAt === null ? "resume" : "pause"}">${active.startedAt === null ? "▶ 再開" : "Ⅱ 一時停止"}</button>
           <button class="primary" data-timer-action="finish">■ 終了・記録</button>
           <button data-timer-action="discard">破棄</button>` :
          '<button class="primary" data-timer-action="start">▶ 自由学習を開始</button>'}</div>
        <small>${active ? (active.startedAt === null ? "一時停止中" : "計測中・別画面でも継続") : ready ? "本を開くと本ごとに計測できます。" : "状態を取得中..."}</small>
        <p class="timer-message" role="status">${bar.hidden ? "" : esc(message)}</p>`;
      if (!active) bar.append(priorForm || document.createRange().createContextualFragment(manualForm(null)));
    }
    for (const panel of panels) {
      panel.hidden = false;
      const id = panel.dataset.bookTimer!;
      if (!panel.querySelector(".timer-book-totals"))
        panel.innerHTML = `<h2>この本の学習時間</h2><p class="timer-book-totals"></p><div class="timer-buttons"><button class="primary" data-timer-action="start" data-book-id="${esc(id)}">▶ この本で学習開始</button></div>${manualForm(id)}<p class="timer-message book-timer-message" role="status"></p>`;
      panel.querySelector(".book-timer-message")!.textContent = bar.hidden ? message : "";
      const totals = sessionTotals(rows(), id);
      panel.querySelector(".timer-book-totals")!.textContent = `今日：${duration(totals.today)} ｜ 累計：${duration(totals.total)}`;
    }
    for (const button of document.querySelectorAll<HTMLButtonElement>("[data-timer-action]")) {
      button.disabled = busy || !ready || (button.dataset.timerAction === "start" && active !== null);
    }
  }
  function apply(snapshot: TimerSnapshot) {
    active = snapshot.active; serverNow = snapshot.now; receivedAt = performance.now();
    ready = true; render();
  }
  async function status() {
    if (!enabled || busy || polling) return;
    polling = true;
    const generation = mutation;
    try {
      const before = active;
      const snapshot = await api("timer", {action: "status"});
      if (generation !== mutation) return;
      if (!ready) message = "";
      apply(snapshot);
      if (before && !snapshot.active) await reloadRows();
    } catch { if (generation === mutation) { ready = false; message = "接続を確認しています。計測状態はMacに保存されています。"; } }
    finally { polling = false; render(); }
  }
  async function action(button: HTMLButtonElement) {
    if (busy || !ready) return;
    const name = button.dataset.timerAction;
    if (name === "discard" && !window.confirm("この学習タイマーを記録せずに破棄しますか？")) return;
    if (name === "finish" && elapsed() > 86400) { message = "24時間を超えました。破棄して実際の学習時間を手入力してください。"; render(); return; }
    mutation++; busy = true; message = ""; render();
    try {
      const snapshot = await api("timer", { action: name,
        ...(name === "start" ? {bookId: button.dataset.bookId || null} :
          {id: active?.id, revision: active?.revision}) });
      apply(snapshot);
      if (snapshot.finished) { await reloadRows(); message = "学習時間を記録しました。"; }
      if (name === "discard") message = "タイマーを破棄しました。";
    } catch (e) {
      message = e instanceof Error ? e.message : String(e);
      try { apply(await api("timer", { action: "status" })); await reloadRows(); }
      catch { ready = false; }
    } finally { busy = false; render(); }
  }
  document.addEventListener("click", e => {
    const button = e.target instanceof Element ? e.target.closest<HTMLButtonElement>("[data-timer-action]") : null;
    if (button) { e.preventDefault(); void action(button); }
  });
  document.addEventListener("submit", async e => {
    const form = e.target;
    if (!(form instanceof HTMLFormElement) || !form.matches("[data-manual-session]")) return;
    e.preventDefault();
    if (busy || !ready) return;
    const data = new FormData(form);
    const minutes = Number(data.get("manualMinutes"));
    const studyDay = day(Date.parse(String(data.get("date")) + "T00:00:00+09:00"));
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440 || !Number.isInteger(studyDay) ||
      studyDay > day(Date.now()) || studyDay < day(Date.now()) - 365) {
      message = "日付は過去1年以内、時間は1〜1440分で入力してください。"; render(); return;
    }
    mutation++; busy = true; message = ""; render();
    try {
      await saveEntry(form, { kind: "session", bookId: form.dataset.bookId || null, method: "manual", seconds: minutes * 60, studyDay });
      form.reset();
      message = "学習時間を記録しました。";
      try { await reloadRows(); } catch { message = "記録済みです。集計の更新は再読み込みしてください。"; }
    } catch (e) { message = e instanceof Error ? e.message : String(e); }
    finally { busy = false; render(); }
  });
  function enable() {
    enabled = true; render(); void status();
    window.setInterval(tick, 250);
    window.setInterval(() => { if (!document.hidden) void status(); }, 3000);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) void status(); });
  }
  return {render, enable};
}
