import { api, saveEntry } from "./api.js";
import { createBookshelf } from "./bookshelf.js";
import { element, esc, view } from "./dom.js";
import { examples } from "./examples.js";
import { searchIndex, searchLibrary } from "./library.js";
import { createMoney } from "./money.js";
import { readingRoadmap } from "./roadmap.js";
import { createTimer } from "./timer.js";
import { readManualStudy } from "./manual-study.js";
import { createStudy } from "./study.js";
import type { Config, Entry, EntryInput, ViewContext } from "./types.js";

const nav = element("#nav");
let config: Config;
let rows: Entry[] = [];
let busy = false;
let latest = 0;
let searchQuery = "";
let searchBook = "";
let searchOrigin = "#shelf";

const timer = createTimer({
  async reloadRows() {
    const seq = ++latest;
    const updated = await api("list");
    if (seq !== latest) return;
    rows = updated;
    if (/^#(book\/|review$)/.test(location.hash)) route();
  },
});
const context: ViewContext = { rows: () => rows, screen, go, run, save };
const money = createMoney(context);
const study = createStudy({ ...context, cloud: () => config.cloud });
const bookshelf = createBookshelf({
  ...context,
  cards: study.cards,
  cloud: () => config.cloud,
  route,
});

function route() {
  const [page, encodedId, encodedIndex, focus] = location.hash.slice(1).split("/");
  const id = decodeRoutePart(encodedId);
  const index = encodedIndex === undefined ? undefined : decodeRoutePart(encodedIndex);
  if (page === "money" && !config.cloud) return money.render();
  if (page === "search") return showSearch();
  if (page === "lesson" && study.open(id)) return focusResult("h1");
  if (page === "roadmap") return screen(readingRoadmap(rows));
  if (page === "review") return study.review();
  if (page === "book") return bookshelf.openBook(id, index, focus === "points");
  bookshelf.shelf();
}

function decodeRoutePart(part = "") {
  try { return decodeURIComponent(part); }
  catch { return part; }
}

function focusResult(selector: string) {
  const target = view.querySelector<HTMLElement>(selector);
  if (!target) return;
  target.tabIndex = -1;
  target.focus({ preventScroll: true });
  target.scrollIntoView({ block: "start" });
}

function startSearch() {
  const [page, id] = location.hash.slice(1).split("/");
  searchBook = page === "book" ? decodeRoutePart(id) : "";
  searchQuery = "";
  searchOrigin = location.hash || "#shelf";
  history.pushState({ lifeolioSearch: true }, "", "#search");
  showSearch();
}

function showSearch() {
  const index = searchIndex(rows, examples);
  if (!index.books.some((book) => book.id === searchBook)) searchBook = "";
  screen(`<section class="card library-search">
    <a id="search-back" href="${esc(searchOrigin)}">← 戻る</a>
    <h1>本棚を検索</h1>
    <form id="library-search" role="search">
      <label>キーワード<input type="search" maxlength="200" placeholder="例：DNS キャッシュ" autocomplete="off"></label>
      <label>検索範囲<select><option value="">すべての本・教材</option>${index.books.map((book) =>
        `<option value="${esc(book.id)}">${esc(book.title)}</option>`).join("")}</select></label>
    </form>
    <p id="search-status" role="status"></p>
    <ul id="search-results"></ul>
  </section>`);
  const form = element<HTMLFormElement>("#library-search");
  const input = element<HTMLInputElement>("#library-search input");
  const select = element<HTMLSelectElement>("#library-search select");
  const status = element("#search-status");
  const results = element("#search-results");
  input.value = searchQuery;
  select.value = searchBook;
  function renderResults() {
    searchQuery = input.value;
    searchBook = select.value;
    const matches = searchLibrary(index, searchQuery, searchBook);
    status.textContent = !searchQuery.trim() ? "キーワードを入力してください。"
      : matches.length ? `${matches.length}件` : "0件。該当する本・章・教材はありません。";
    results.innerHTML = matches.map((item) => `<li><a href="${esc(item.href)}">
      <small>${[item.kind, item.book, item.chapter].filter(Boolean).map(esc).join(" › ")}</small>
      <strong>${esc(item.title)}</strong>
      ${item.snippet ? `<span>${esc(item.snippet)}</span>` : ""}
    </a></li>`).join("");
  }
  let composing = false;
  input.addEventListener("compositionstart", () => { composing = true; });
  input.addEventListener("compositionend", () => { composing = false; renderResults(); });
  input.oninput = (event) => {
    if (!composing && !(event as InputEvent).isComposing) renderResults();
  };
  select.onchange = renderResults;
  form.onsubmit = (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (!composing) renderResults();
  };
  element<HTMLAnchorElement>("#search-back").onclick = (event) => {
    if (!history.state?.lifeolioSearch || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    history.back();
  };
  renderResults();
  window.scrollTo(0, 0);
  requestAnimationFrame(() => {
    if (input.isConnected) input.focus({ preventScroll: true });
  });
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
  element("#notice").textContent = "";
  timer.render();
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
  if (!config?.signed && !nav.children.length) return;
  if (location.hash === "#money" && !config.cloud) void run(refresh);
  else route();
});

async function refresh() {
  const seq = ++latest;
  const list = await api("list");
  if (seq !== latest) return;
  rows = list;
  nav.innerHTML =
    '<button data-action="home">本棚</button><button data-action="search">検索</button><button data-action="roadmap">読書計画</button><button data-action="review">振り返り</button>' +
    (config.cloud ? '<button data-action="logout">ログアウト</button>' : '<a class="money-nav" href="#money">お金</a>');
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
  if (!button || button.hasAttribute("data-timer-action") || (button.form && !button.dataset.action)) return;
  e.preventDefault();
  run(async () => {
    const { action, open } = button.dataset;
    if (open) {
      study.open(open);
      return;
    }
    if (action === "search") {
      if (location.hash !== "#search") return startSearch();
      requestAnimationFrame(() => view.querySelector<HTMLInputElement>("#library-search input")?.focus());
      return;
    }
    if (action === "logout") {
      await api("logout");
      location.reload();
    }
    if (action === "home") {
      history.pushState(null, "", "#shelf");
      await refresh();
    }
    if (action === "roadmap") {
      if (location.hash !== "#roadmap") history.pushState(null, "", "#roadmap");
      await refresh();
    }
    if (action === "review") {
      if (location.hash !== "#review") history.pushState(null, "", "#review");
      await refresh();
    }
    if (action === "addBook") bookshelf.editor();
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
    } else if (form.id === "manual-study") {
      await save(form, readManualStudy(form));
      route();
      element("#notice").textContent = "学習時間を記録しました。";
    } else if (form.id.startsWith("money-save-")) {
      await money.submit(form);
    } else {
      await study.submit(form);
    }
  });
});
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && view.querySelector(".hero, .shelves, .reading-roadmap") && !busy)
    run(refresh);
});
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js");
if (location.hash === "#search") view.innerHTML = '<p role="status">本棚を読み込んでいます…</p>';
run(async () => {
  config = await api("config");
  if (config.signed) {
    await refresh();
    if (!config.cloud) timer.enable();
  }
  else login();
});
