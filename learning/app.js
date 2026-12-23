import { day, source, sample, path, due, answers, summary } from "./model.js";
const $ = (s) => document.querySelector(s),
  view = $("#view"),
  nav = $("#nav");
const esc = (v) =>
  String(v ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const fail = (message) => {
  $("#error").textContent = message;
  window.scrollTo(0, 0);
};
let config,
  rows = [],
  current,
  busy = false,
  latest = 0;
async function api(route, data = {}) {
  const r = await fetch("/" + route, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  }).catch(() => {
    throw Error(
      "通信が途切れました。入力を残しています。再接続後に同じ操作をお試しください。",
    );
  });
  if (!r.ok)
    throw Error(
      r.status === 401
        ? "ログインを確認してください。期限切れの場合は再読み込みしてください。"
        : "通信または処理に失敗しました。接続と入力を確認して再試行してください。",
    );
  return r.json();
}
function screen(html) {
  current = null;
  fail("");
  view.innerHTML = html;
}
function login() {
  screen(`<div class="card"><div class="tag">LEARNING</div><h1>今日の疑問を、明日の理解に。</h1>
 <p>${config.cloud ? "Supabase の登録済みアカウントを使用します。" : "ローカル試用専用です。架空のメールと専用パスワードで新規登録してください。"}</p>
 <form id="login"><label>メールアドレス<input required type="email" name="email" autocomplete="username"></label><label>パスワード（8文字以上）<input type="password" name="password" required minlength="8" autocomplete="current-password"></label>
 <div class="row"><button class="primary">ログイン</button>${config.cloud ? "" : '<button value="register">新規登録</button>'}</div></form></div>`);
}
const lessons = () =>
  rows.filter((x) => x.kind === "lesson").sort((a, b) => b.time - a.time);
const date = (d) =>
  new Date(d * 86400000).toISOString().slice(5, 10).replace("-", "/");
function cards(items) {
  return (
    '<div class="tiles">' +
    items
      .map((x) => {
        const next = due(rows, x.id);
        return `<button data-open="${esc(x.id)}"><small>${x.sample ? "サンプル" : "AI"} ・ ${esc(x.book || "書名なし")}</small><strong>${esc(x.theme)}</strong>${esc(x.question)}<br><small>${next === null ? (answers(rows, x.id).length ? "復習完了" : "確認問題へ") : "復習 " + date(next)}</small></button>`;
      })
      .join("") +
    "</div>"
  );
}
function home() {
  const s = summary(rows),
    items = lessons();
  const pending = items
    .filter(
      (x) => due(rows, x.id) != null && due(rows, x.id) <= day(Date.now()),
    )
    .sort((a, b) => due(rows, a.id) - due(rows, b.id));
  const target =
    pending[0] || items.find((x) => !answers(rows, x.id).length) || items[0];
  screen(`<div class="card hero"><div class="tag">TODAY　/　${s.status}</div><h1>${target ? esc(target.theme) : "今日は何を知りたいですか？"}</h1>
 <p>${target ? esc(target.question) : "小さな疑問をひとつ、短い教材にしてみましょう。"}</p>
 ${target ? `<button data-open="${esc(target.id)}">${pending.length ? "復習する" : "続きを開く"} →</button>` : '<button data-action="ask">新しい質問 →</button>'}</div>
 <div class="card"><div class="tag">THIS WEEK　/　月曜始まり・日本時間</div><h2>今週の振り返り</h2>
 <div class="stats"><div><small>学習回数</small><b>${s.count} 回</b></div><div><small>合計時間</small><b>${s.minutes} 分</b></div><div><small>再挑戦で理解</small><b>${s.compared ? s.improved + " 回" : "—"}</b></div></div>
 <p>${s.count ? `今週は ${s.count} 回、学びに時間を取りました。` : "今週の記録はまだありません。"}${s.improved ? "前に難しかった問題を説明できました。" : pending.length ? "今日は復習を1問だけ試してみましょう。" : ""}</p>
 <small>再挑戦で理解 ＝ 前回「もう一度」から今回「できた」に変わった回数</small>
 ${s.status === "未記録" ? '<p><button data-action="rest">今日は休養として記録</button></p>' : ""}</div>
 <h2>教材一覧 ・ ${items.length}</h2>${items.length ? '<input id="filter" aria-label="教材を検索" placeholder="テーマ・書名・質問で検索"><div id="cards">' + cards(items) + "</div>" : ""}`);
  if ($("#filter"))
    $("#filter").oninput = (e) =>
      ($("#cards").innerHTML = cards(
        items.filter((x) =>
          [x.theme, x.book, x.question]
            .join(" ")
            .toLowerCase()
            .includes(e.target.value.toLowerCase()),
        ),
      ));
}
function ask() {
  screen(`<div class="card"><div class="tag">QUESTION</div><h1>新しい質問</h1>
 <p>${config.ai ? "AI には質問とメモだけを送信します。原著は参照しません。" : "AI 未接続 ・ 質問内容にかかわらず固定の DNS サンプルを表示します。"}</p>
 <form id="ask"><label>質問<textarea name="question" rows="2" maxlength="500" required>${config.ai ? "" : "DNS キャッシュはなぜ速い？"}</textarea></label>
 <details><summary>書名・参照位置・メモ（任意）</summary><label>書名<input name="book" maxlength="150"></label><div class="row"><label>位置の種類<select name="unit"><option value="">指定なし</option><option>ページ</option><option>位置No</option><option>％</option></select></label><label>値<input name="position" inputmode="decimal" maxlength="12"></label></div><label>メモ<textarea name="note" maxlength="2000"></textarea></label></details>
 <button class="primary">${config.ai ? "AI で教材を生成" : "DNS サンプルを試す"}</button></form><div id="preview"></div></div>`);
  $("#ask").oninput = () => $("#preview").replaceChildren();
}
function diagram(d, hit = false) {
  const nodes = path(d, hit);
  $("#diagram").innerHTML = nodes
    ? `<div class="stage">${d.type === "dns" ? `<div class="row"><button data-action="hit" aria-pressed="${hit}">キャッシュあり</button><button data-action="miss" aria-pressed="${!hit}">キャッシュなし</button></div><p>${hit ? "有効な答えをすぐ返す ・ 追加問い合わせ 0 回" : "委任情報も未保存 ・ 追加問い合わせ 3 回"}</p>` : ""}<div class="nodes">${nodes.map((n) => '<span class="node">' + esc(n) + "</span>").join(" → ")}</div></div>`
    : "<p>図を表示できません。本文はそのまま読めます。</p>";
}
function detail(x) {
  const history = answers(rows, x.id),
    last = history.at(-1);
  screen(`<div class="card"><div class="tag">${x.sample ? "DNS サンプル" : "AI 生成"} ・ ${esc(x.book)} ${esc(x.unit)} ${esc(x.position)}</div><h1>${esc(x.theme)}</h1><p>${esc(x.question)}</p><div class="prose">${esc(x.body)}</div><div id="diagram"></div><p>${esc(x.note)}</p></div>
 <div class="card"><h2>確認問題</h2><p>${esc(x.quiz)}</p>
 <form id="study"><label>自分の言葉で回答<textarea name="reply" maxlength="1000"></textarea></label>
 <details><summary>解答例を見る</summary><p>${esc(x.answer)}</p></details>
 <div class="row"><label>自己評価<select name="result"><option value="">時間のみ記録</option><option value="yes">できた</option><option value="no">もう一度</option></select></label><label>学習時間（分）<input required name="minutes" type="number" min="0" max="1440" placeholder="0〜1440"></label></div>
 <button class="primary">学習を記録</button></form></div>
 <div class="card"><h2>回答履歴</h2>${
   last
     ? history
         .slice()
         .reverse()
         .map(
           (a, i) =>
             `<p>${["今回", "前回"][i] || ""} ${date(day(a.time))} ・ ${a.result ? "できた" : "もう一度"} ・ ${a.minutes}分<br>${esc(a.reply)}</p>`,
         )
         .join("")
     : "まだ回答はありません。"
 }<button data-action="home">ホームへ</button></div>`);
  current = x;
  diagram(x.diagram);
}
async function save(form, data) {
  const body = JSON.stringify(data);
  if (form.lastBody !== body) {
    form.lastBody = body;
    form.pending = { ...data, id: crypto.randomUUID(), time: Date.now() };
  }
  rows = await api("save", form.pending);
  return form.pending;
}
async function refresh() {
  const seq = ++latest;
  const list = await api("list");
  if (seq !== latest) return;
  rows = list;
  nav.innerHTML =
    '<button data-action="home">ホーム</button><button data-action="ask">＋ 質問</button><button data-action="logout">ログアウト</button>';
  home();
}
async function run(fn) {
  if (busy) return;
  busy = true;
  $("#error").textContent = "";
  document.body.inert = true;
  try {
    await fn();
  } catch (e) {
    fail(e.message);
  } finally {
    busy = false;
    document.body.inert = false;
  }
}
document.addEventListener("click", (e) => {
  const button = e.target.closest("button");
  if (!button || (button.form && !button.dataset.action)) return;
  e.preventDefault();
  run(async () => {
    const { action, open } = button.dataset;
    if (open) return detail(lessons().find((x) => x.id === open));
    if (action === "logout") {
      await api("logout");
      location.reload();
    }
    if (action === "home") await refresh();
    if (action === "ask") ask();
    if (action === "rest") {
      await save(button, { kind: "rest" });
      home();
    }
    if (["hit", "miss"].includes(action))
      diagram(current.diagram, action === "hit");
  });
});
document.addEventListener("submit", (e) => {
  e.preventDefault();
  const form = e.target,
    data = Object.fromEntries(new FormData(form));
  run(async () => {
    switch (form.id) {
      case "login":
        await api("login", {
          ...data,
          register: e.submitter?.value === "register",
        });
        await refresh();
        break;
      case "ask": {
        if (!source(data)) {
          form.querySelector("details").open = true;
          throw Error(
            "質問と参照位置を確認してください。ページと位置Noは正の整数、％は0〜100です。",
          );
        }
        current = {
          ...data,
          ...(config.ai ? await api("generate", data) : sample),
          kind: "lesson",
        };
        $("#preview").innerHTML =
          `<form id="save"><h2>プレビュー ・ ${esc(current.theme)}</h2><label>解説（編集可）<textarea rows="5" required maxlength="10000" name="body">${esc(current.body)}</textarea></label><label>メモから差し替え（Markdown・テキスト）<input id="file" type="file" accept=".md,.txt"></label><div id="diagram"></div><p>確認問題 ・ ${esc(current.quiz)}</p><details><summary>解答例</summary><p>${esc(current.answer)}</p></details><button class="primary">教材を保存</button></form>`;
        diagram(current.diagram);
        $("#file").onchange = (ev) =>
          run(async () => {
            const f = ev.target.files[0];
            if (!f) return;
            if (f.size > 40000 || !/\.(md|txt)$/i.test(f.name))
              throw Error("小さな md / txt ファイルを選択してください。");
            const text = await f.text();
            if (!text.trim() || text.length > 10000)
              throw Error("1〜10000文字で入力してください。");
            $("#save textarea").value = text;
          });
        $("#preview").scrollIntoView();
        break;
      }
      case "save":
        detail(await save(form, { ...current, body: data.body }));
        break;
      case "study": {
        if (Boolean(data.reply.trim()) !== Boolean(data.result))
          throw Error(
            "回答と自己評価を両方入力するか、両方空欄にしてください。",
          );
        await save(form, {
          kind: "study",
          parent: current.id,
          minutes: Number(data.minutes),
          reply: data.reply.trim(),
          result: data.result ? data.result === "yes" : null,
        });
        detail(current);
        $("#mode").textContent = "学習を記録しました。";
        setTimeout(() => ($("#mode").textContent = mode()), 4000);
        break;
      }
    }
  });
});
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && $(".hero") && !busy) run(refresh);
});
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js");
run(async () => {
  config = await api("config");
  const label = mode();
  $("#mode").textContent = label;
  if (config.signed) await refresh();
  else login();
});
function mode() {
  return (
    (config.cloud ? "Supabase" : "ローカル試用 ・ この Mac に保存") +
    (config.ai ? " ｜ AI 接続設定あり" : " ｜ AI 未接続・サンプル教材")
  );
}
