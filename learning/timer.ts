import { api } from "./api.js";
import { element, esc } from "./dom.js";
import type { ActiveTimer, TimerSnapshot } from "./types.js";

const clock = (seconds: number) => {
  const n = Math.max(0, Math.floor(seconds));
  return [Math.floor(n / 3600), Math.floor(n / 60) % 60, n % 60]
    .map(x => String(x).padStart(2, "0")).join(":");
};
export function createTimer({ reloadRows }: { reloadRows: () => Promise<void> }) {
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
  function tick() {
    const output = bar.querySelector("output");
    if (output) output.textContent = clock(elapsed());
  }
  function render(force = false) {
    if (!enabled) return;
    // On a book page, avoid displaying two idle timers. A running timer
    // remains visible on every screen.
    const panels = document.querySelectorAll<HTMLElement>("[data-book-timer]");
    bar.hidden = !active && !message;
    const signature = JSON.stringify([ready, active?.id, active?.revision, busy, message, bar.hidden]);
    if (signature !== cachedState || force) {
      cachedState = signature;
      bar.innerHTML = `<div class="timer-head"><div>
        <strong>${active ? esc(active.bookTitle) : "学習タイマー"}</strong></div>
        <output aria-label="計測時間">${clock(elapsed())}</output></div>
        <div class="timer-buttons">${active ?
          `<button data-timer-action="${active.startedAt === null ? "resume" : "pause"}">${active.startedAt === null ? "▶ 再開" : "Ⅱ 一時停止"}</button>
           <button class="primary" data-timer-action="finish">■ 終了・記録</button>
           <button data-timer-action="discard">破棄</button>` :
          ""}</div>
        <small>${active ? (active.startedAt === null ? "一時停止中" : "計測中・別画面でも継続") : ready ? "本を開くと本ごとに計測できます。" : "状態を取得中..."}</small>
        <p class="timer-message" role="status">${bar.hidden ? "" : esc(message)}</p>`;
    }
    for (const panel of panels) panel.hidden = false;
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
    const confirmLong = name === "finish" && elapsed() >= 7200;
    if (confirmLong && !window.confirm(`計測時間は ${clock(elapsed())} です。この時間を保存しますか？`)) return;
    mutation++; busy = true; message = ""; render();
    try {
      const snapshot = await api("timer", { action: name,
        ...(name === "start" ? {bookId: button.dataset.bookId || null} :
          {id: active?.id, revision: active?.revision, confirmLong}) });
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
    if (button) { e.preventDefault(); e.stopPropagation(); void action(button); }
  });
  function enable() {
    enabled = true; render(); void status();
    window.setInterval(tick, 250);
    window.setInterval(() => { if (!document.hidden) void status(); }, 3000);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) void status(); });
  }
  return {render, enable};
}
