import { api, saveEntry } from "./api.js";
import { createBookshelf } from "./bookshelf.js";
import { element, view } from "./dom.js";
import { createStudy } from "./study.js";
import type { Config, Entry, EntryInput, ViewContext } from "./types.js";

const nav = element("#nav");
let config: Config;
let rows: Entry[] = [];
let busy = false;
let latest = 0;

const context: ViewContext = { rows: () => rows, screen, go, run, save };
const study = createStudy({ ...context, config: () => config, mode });
const bookshelf = createBookshelf({
  ...context,
  cards: study.cards,
  ask: study.ask,
  route,
});

function route() {
  const [page, id, index] = location.hash.slice(1).split("/");
  if (page === "review") return study.review();
  if (page === "book") return bookshelf.openBook(id, index);
  bookshelf.shelf();
}

function fail(message: string) {
  element("#error").textContent = message;
  window.scrollTo(0, 0);
}

async function save<T extends EntryInput>(control: HTMLElement, data: T) {
  const saved = await saveEntry(control, data);
  rows = saved.rows;
  return saved.entry;
}

function screen(html: string) {
  study.reset();
  fail("");
  view.innerHTML = html;
}
function login() {
  screen(`<div class="card"><div class="tag">LEARNING</div><h1>今日の疑問を、明日の理解に。</h1>
 <p>Supabase の登録済みアカウントを使用します。</p>
 <form id="login"><label>メールアドレス<input required type="email" name="email" autocomplete="username"></label><label>パスワード（8文字以上）<input type="password" name="password" required minlength="8" autocomplete="current-password"></label>
 <div class="row"><button class="primary">ログイン</button></div></form></div>`);
}
function go(hash: string) {
  if (location.hash === "#" + hash) route();
  else location.hash = hash;
}
window.addEventListener("hashchange", () => {
  if (config?.signed || nav.children.length) route();
});

async function refresh() {
  const seq = ++latest;
  const list = await api("list");
  if (seq !== latest) return;
  rows = list;
  nav.innerHTML =
    '<button data-action="home">本棚</button><button data-action="review">振り返り</button><button data-action="ask">＋ 質問</button>' +
    (config.cloud ? '<button data-action="logout">ログアウト</button>' : "");
  route();
}
async function run(fn: () => void | Promise<void>) {
  if (busy) return;
  busy = true;
  element("#error").textContent = "";
  document.body.inert = true;
  try {
    await fn();
  } catch (e) {
    fail(e instanceof Error ? e.message : String(e));
  } finally {
    busy = false;
    document.body.inert = false;
  }
}
document.addEventListener("click", (e) => {
  const button =
    e.target instanceof Element ? e.target.closest("button") : null;
  if (!button || (button.form && !button.dataset.action)) return;
  e.preventDefault();
  run(async () => {
    const { action, open } = button.dataset;
    if (open) return study.open(open);
    if (action === "logout") {
      await api("logout");
      location.reload();
    }
    if (action === "home") {
      history.pushState(null, "", "#shelf");
      await refresh();
    }
    if (action === "review") {
      if (location.hash !== "#review") history.pushState(null, "", "#review");
      await refresh();
    }
    if (action === "addBook") bookshelf.editor();
    if (action === "ask") study.ask();
    if (action === "rest") {
      await study.rest(button);
      route();
    }
    if (action === "hit" || action === "miss")
      study.toggleDiagram(action === "hit");
  });
});
document.addEventListener("submit", (event) => {
  const form = event.target;
  if (!(form instanceof HTMLFormElement)) return;
  event.preventDefault();
  run(async () => {
    if (form.id === "login") {
      await api("login", Object.fromEntries(new FormData(form)));
      await refresh();
    } else {
      await study.submit(form);
    }
  });
});
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && view.querySelector(".hero, .shelves") && !busy)
    run(refresh);
});
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js");
run(async () => {
  config = await api("config");
  const label = mode();
  element("#mode").textContent = label;
  if (config.signed) await refresh();
  else login();
});
function mode() {
  return (
    (config.cloud ? "Supabase" : "ローカル試用 ・ この Mac に保存") +
    (config.ai ? " ｜ AI 接続設定あり" : " ｜ AI 未接続・サンプル教材")
  );
}
