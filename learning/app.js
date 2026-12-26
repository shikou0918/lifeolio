import { examples } from "./examples.js";
import {
  coverOK,
  day,
  source,
  sample,
  path,
  due,
  answers,
  summary,
} from "./model.js";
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
 <p>Supabase の登録済みアカウントを使用します。</p>
 <form id="login"><label>メールアドレス<input required type="email" name="email" autocomplete="username"></label><label>パスワード（8文字以上）<input type="password" name="password" required minlength="8" autocomplete="current-password"></label>
 <div class="row"><button class="primary">ログイン</button></div></form></div>`);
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
const coverPicker =
  '<div class="lookup"><label>表紙を探す<input id="lookupQuery" maxlength="150" placeholder="書名または ISBN"></label><button type="button" id="lookup">表紙を検索</button><small>検索時に書名または ISBN を Open Library に送信します。</small><div id="choices" role="status"></div></div><label>表紙画像（任意）<input type="file" id="coverFile" accept="image/jpeg,image/png,image/webp"></label><small>JPEG・PNG・WebP、10 MB まで。縮小した画像を本と同じ保存先に記録します。</small>';
function bindLookup(title = "") {
  const query = $("#lookupQuery"),
    file = $("#coverFile"),
    choices = $("#choices"),
    button = $("#lookup"),
    name = $("#editor [name=title]");
  query.value = title;
  if (name) query.placeholder = "空欄の場合は上の書名で検索";
  let version = 0;
  const clear = () => {
    version++;
    choices.replaceChildren();
    delete file.dataset.selected;
  };
  query.oninput = clear;
  file.onchange = clear;
  query.onkeydown = (e) => {
    if (e.key === "Enter" && !e.isComposing) {
      e.preventDefault();
      button.click();
    }
  };
  button.onclick = async () => {
    const text = query.value.trim() || name?.value.trim() || "";
    clear();
    if (!text) {
      choices.textContent = "書名または ISBN を入力してください。";
      return;
    }
    const request = version;
    button.disabled = true;
    choices.textContent = "表紙を検索しています…";
    try {
      const { items, invalid } = await api("covers", { query: text });
      if (request !== version) return;
      if (invalid) {
        choices.textContent = "ISBN の数字を確認してください。";
        return;
      }
      if (!items.length) {
        choices.textContent =
          "表紙が見つかりません。別の書名や ISBN、画像ファイルをお試しください。";
        return;
      }
      choices.innerHTML =
        '<p>使う表紙を選択してください。</p><div class="matches"></div>';
      const grid = choices.querySelector(".matches");
      for (const item of items) {
        const option = document.createElement("button");
        option.type = "button";
        option.setAttribute("aria-pressed", "false");
        const img = document.createElement("img");
        img.src = item.image;
        img.alt = "";
        option.append(
          img,
          document.createTextNode(
            [item.title || item.isbn, item.author].filter(Boolean).join(" ／ "),
          ),
        );
        option.onclick = () => {
          file.value = "";
          file.dataset.selected = item.image;
          for (const el of grid.children)
            el.setAttribute("aria-pressed", String(el === option));
          if (
            name &&
            item.title &&
            (!name.value.trim() || (name.value.trim() === text && item.isbn))
          )
            name.value = item.title;
          choices.querySelector("p").textContent =
            "表紙を選択しました。書名を確認して保存してください。";
        };
        grid.append(option);
      }
      if (items.length === 1) grid.firstChild.click();
    } catch {
      choices.textContent =
        "表紙を取得できませんでした。時間をおいて再検索するか画像を選んでください。";
    } finally {
      button.disabled = false;
    }
  };
}
async function readCover() {
  if ($("#lookup")?.disabled)
    throw Error("表紙の検索が終わるまでお待ちください。");
  const input = $("#coverFile");
  const file = input?.dataset.selected
    ? new Blob(
        [
          Uint8Array.from(atob(input.dataset.selected.split(",")[1]), (c) =>
            c.charCodeAt(0),
          ),
        ],
        { type: "image/jpeg" },
      )
    : input?.files[0];
  if (!file) return;
  if (
    !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
    file.size > 10 * 1024 * 1024
  )
    throw Error("10 MB 以下の JPEG・PNG・WebP を選んでください。");
  const bitmap = await createImageBitmap(file).catch(() => {
    throw Error("画像を開けません。別の画像を選んでください。");
  });
  try {
    const canvas = document.createElement("canvas");
    for (const size of [720, 540, 400, 300, 200]) {
      const ratio = Math.min(1, size / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
      canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL("image/jpeg", 0.86);
      if (coverOK(data)) return data;
    }
    throw Error("画像を縮小できませんでした。");
  } finally {
    bitmap.close();
  }
}
function library() {
  const ordered = rows.slice().sort((a, b) => a.time - b.time);
  const books = ordered
    .filter((x) => x.kind === "book")
    .map((b) => ({
      ...b,
      cover:
        ordered.findLast((x) => x.kind === "cover" && x.parent === b.id)
          ?.cover ?? b.cover,
      chapters: ordered
        .filter((c) => c.kind === "chapter" && c.parent === b.id)
        .map((c) => {
          const change =
            ordered.findLast(
              (r) => r.kind === "revision" && r.parent === c.id,
            ) || c;
          return {
            ...c,
            title: change.title,
            points: change.points.split("\n").filter((t) => t.trim()),
            items: lessons().filter((x) => x.chapter === c.id),
          };
        }),
    }));
  for (const item of lessons().filter((x) => x.book.trim() && !x.chapter)) {
    let book = books.find((b) => b.title === item.book);
    if (!book) {
      book = {
        id: "saved-" + item.id,
        title: item.book,
        chapters: [],
        derived: true,
      };
      books.push(book);
    }
    book.chapters.push({
      id: item.id,
      title: item.theme,
      points: [item.body.split("。")[0]],
      items: [item],
      derived: true,
    });
  }
  return books;
}
const progressDate = (chapter) =>
  /^読書進捗（(\d{4}-\d{2}-\d{2})）$/.exec(chapter.title)?.[1];
function readingProgress(chapters) {
  let latestDate = "";
  let progress;
  for (const chapter of chapters) {
    const date = progressDate(chapter);
    if (!date || date < latestDate) continue;
    const rate = chapter.points
      .map((point) => /^進捗率[：:]\s*(\d{1,3}(?:\.\d+)?)\s*[%％]$/.exec(point.trim()))
      .find(Boolean);
    if (!rate || Number(rate[1]) > 100) continue;
    latestDate = date;
    progress = Number(rate[1]);
  }
  return progress;
}
function chapterHeading(chapter, index) {
  const numbered = /^(第[0-9０-９]+章)\s+(.+)$/.exec(chapter.title);
  return numbered
    ? { label: numbered[1], title: numbered[2] }
    : { label: `第${index + 1}章`, title: chapter.title };
}
function shelf() {
  const books = library();
  const list = books.length ? books : examples;
  const loose = lessons().filter((x) => !x.book.trim() && !x.chapter);
  screen(`<div class="shelf-head"><div><div class="tag">MY LIBRARY</div><h1>読んでいる本</h1></div><button class="primary" data-action="addBook">＋ 本を追加</button></div>
 <div class="shelf-tools"><small>${books.length ? "全" : "サンプル "}${list.length}冊</small>
 <div role="group" aria-label="本の並べ方"><button data-layout="covers">表紙</button><button data-layout="spines">背表紙</button></div></div>
 <div class="shelves">${list
   .map(
     (b, i) => {
       const rate = readingProgress(b.chapters);
       const progress = rate === undefined ? "" : `${rate}%`;
       const chapterCount = b.chapters.filter((chapter) => !progressDate(chapter)).length;
       return `<a class="volume tone${i % 4}" href="#book/${esc(b.id)}" title="${esc(b.title)}" aria-label="${esc(b.title)} ・ ${chapterCount}章${progress ? " ・ 読書進捗 " + progress : ""}">
 <div class="jacket"><small>LIFEOLIO</small><strong>${esc(b.title)}</strong><span aria-hidden="true"></span><em>${chapterCount}章</em>${coverOK(b.cover) ? `<img class="real-cover" alt="" src="${b.cover}">` : ""}${progress ? `<b class="reading-progress">${progress}</b>` : ""}</div></a>`;
     },
   )
   .join("")}</div>
 ${loose.length ? '<h2>書名のない教材</h2><div id="cards">' + cards(loose) + "</div>" : ""}`);
  const layout = (value) => {
    $(".shelves").classList.toggle("spines", value === "spines");
    for (const button of view.querySelectorAll("[data-layout]")) {
      button.setAttribute(
        "aria-pressed",
        String(button.dataset.layout === value),
      );
    }
  };
  layout(localStorage.getItem("book-layout") || "covers");
  for (const button of view.querySelectorAll("[data-layout]"))
    button.onclick = () => {
      layout(button.dataset.layout);
      localStorage.setItem("book-layout", button.dataset.layout);
    };
}
function route() {
  const [page, id, index] = location.hash.slice(1).split("/");
  if (page === "review") return review();
  if (page !== "book") return shelf();
  const book =
    library().find((b) => b.id === id) || examples.find((b) => b.id === id);
  if (!book) return shelf();
  const progressNotes = book.chapters.filter(progressDate);
  const chapters = book.chapters.filter((chapter) => !progressDate(chapter));
  const requested = index === undefined
    ? undefined
    : book.chapters.find((c) => c.id === index) || book.chapters[Number(index)];
  const requestedProgress = requested && progressDate(requested);
  const chosen = (requestedProgress ? undefined : requested) || chapters[0];
  const heading = chosen && chapterHeading(chosen, chapters.indexOf(chosen));
  const rate = readingProgress(progressNotes);
  const demo = examples.includes(book);
  const base = "#book/" + esc(book.id);
  screen(`<a class="back" href="#shelf">← 本棚</a><h1>${esc(book.title)}</h1>
 ${!demo && !book.derived ? `<details><summary>表紙を${book.cover ? "変更" : "設定"}</summary><form id="coverEdit">${coverPicker}<div class="row"><button class="primary">表紙を保存</button>${book.cover ? '<button value="reset">標準の装丁に戻す</button>' : ""}</div></form></details>` : ""}
 ${progressNotes.length ? `<details ${requestedProgress ? "open" : ""}><summary>読書進捗${rate === undefined ? "" : ` ${rate}%`}</summary>
 ${progressNotes.map((note) => `<section><h3>${esc(note.title)}</h3><ul>${note.points.map((point) => `<li>${esc(point)}</li>`).join("")}</ul>
 <button data-edit-progress="${esc(note.id)}">進捗メモを編集</button></section>`).join("")}</details>` : ""}
 <div class="reader"><aside><h2>目次</h2>${chapters.map((c, i) => {
   const { label, title } = chapterHeading(c, i);
   return `<a href="${base}/${esc(c.id ?? i)}" ${c === chosen ? 'aria-current="page"' : ""}><small>${esc(label)}</small>${esc(title)}</a>`;
 }).join("")}
 ${!demo && !book.derived ? '<button id="addChapter">＋ 章を追加</button>' : ""}</aside>
 <article class="card">${
   chosen
     ? `<div class="tag">${demo ? "サンプル ・ " : ""}${esc(heading.label)}</div><h2>${esc(heading.title)}</h2>
 ${chosen.summary ? `<p>${esc(chosen.summary)}</p>` : ""}
 <h3>この章のポイント</h3><ol class="keypoints">${chosen.points.map((p) => "<li>" + esc(p) + "</li>").join("")}</ol>
 ${chosen.hint ? `<p class="hint">${esc(chosen.hint)}</p>` : ""}
 ${chosen.items?.length ? "<h3>関連教材</h3>" + cards(chosen.items) : ""}
 ${!demo && !chosen.derived ? '<div class="row"><button id="editChapter">要点を編集</button><button class="primary" id="chapterAsk">この章で質問する</button></div>' : ""}`
     : "<h2>最初の章を追加しましょう</h2><p>章のタイトルと覚えておきたいことを入力できます。</p>"
 }</article></div>`);
  if ($("#coverEdit")) bindLookup(book.title);
  if ($("#coverEdit"))
    $("#coverEdit").onsubmit = (e) => {
      e.preventDefault();
      e.stopPropagation();
      const reset = e.submitter?.value === "reset",
        form = e.target;
      run(async () => {
        const cover = reset ? "" : await readCover();
        if (cover === undefined) throw Error("表紙画像を選んでください。");
        await save(form, { kind: "cover", parent: book.id, cover });
        go("shelf");
      });
    };
  if ($("#addChapter")) $("#addChapter").onclick = () => editor(book);
  for (const button of view.querySelectorAll("[data-edit-progress]"))
    button.onclick = () =>
      editor(book, progressNotes.find((note) => note.id === button.dataset.editProgress));
  if ($("#editChapter")) $("#editChapter").onclick = () => editor(book, chosen);
  if ($("#chapterAsk")) $("#chapterAsk").onclick = () => ask(book, chosen);
}
function editor(book, chapter) {
  screen(
    `<div class="card"><a href="#shelf" id="cancel">← 戻る</a><h1>${book ? esc(book.title) : "本を追加"}</h1><form id="editor"><label>${book ? "章のタイトル" : "書名"}<input required name="title" maxlength="150" value="${esc(chapter?.title)}"></label>${book ? `<label>この章のポイント（1行に1つ）<textarea name="points" required rows="6" maxlength="5000">${esc(chapter?.points.join("\n"))}</textarea></label>` : coverPicker}<button class="primary">保存</button></form></div>`,
  );
  $("#cancel").onclick = (e) => {
    e.preventDefault();
    route();
  };
  if (!book) bindLookup();
  $("#editor input").focus();
  $("#editor").onsubmit = (e) => {
    e.preventDefault();
    e.stopPropagation();
    const form = e.target;
    run(async () => {
      const values = Object.fromEntries(new FormData(form));
      if (!values.title.trim() || (book && !values.points.trim()))
        throw Error("空白だけでは登録できません。");
      if (!book) values.cover = await readCover();
      const saved = await save(form, {
        ...values,
        title: values.title.trim(),
        kind: chapter ? "revision" : book ? "chapter" : "book",
        parent: chapter?.id ?? book?.id,
      });
      go(
        "book/" +
          (book?.id ?? saved.id) +
          (book ? "/" + (chapter?.id ?? saved.id) : ""),
      );
    });
  };
}
function go(hash) {
  if (location.hash === "#" + hash) route();
  else location.hash = hash;
}
window.addEventListener("hashchange", () => {
  if (config?.signed || nav.children.length) route();
});

function review() {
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
function ask(book, chapter) {
  screen(`<div class="card"><div class="tag">QUESTION</div><h1>新しい質問</h1>
 <p>${config.ai ? "AI には質問とメモだけを送信します。原著は参照しません。" : "AI 未接続 ・ 質問内容にかかわらず固定の DNS サンプルを表示します。"}</p>
 <form id="ask"><label>質問<textarea name="question" rows="2" maxlength="500" required>${config.ai ? "" : "DNS キャッシュはなぜ速い？"}</textarea></label>
 <details><summary>書名・参照位置・メモ（任意）</summary><label>書名<input name="book" maxlength="150"></label><div class="row"><label>位置の種類<select name="unit"><option value="">指定なし</option><option>ページ</option><option>位置No</option><option>％</option></select></label><label>値<input name="position" inputmode="decimal" maxlength="12"></label></div><label>メモ<textarea name="note" maxlength="2000"></textarea></label></details>
 <button class="primary">${config.ai ? "AI で教材を生成" : "DNS サンプルを試す"}</button></form><div id="preview"></div></div>`);
  if (chapter) {
    $("#ask").dataset.chapter = chapter.id;
    $("#ask [name=book]").value = book.title;
    $("#ask [name=book]").readOnly = true;
    $("#ask").insertAdjacentHTML(
      "afterbegin",
      `<p>${esc(book.title)} › ${esc(chapter.title)}</p>`,
    );
  }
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
 }<button data-action="home">本棚へ</button></div>`);
  if (x.chapter) {
    const chapter = rows.find((c) => c.id === x.chapter);
    if (chapter)
      view.insertAdjacentHTML(
        "afterbegin",
        `<a href="#book/${esc(chapter.parent)}/${esc(chapter.id)}" id="backChapter">← 章に戻る</a>`,
      );
    if ($("#backChapter"))
      $("#backChapter").onclick = (e) => {
        e.preventDefault();
        go("book/" + chapter.parent + "/" + chapter.id);
      };
  }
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
    '<button data-action="home">本棚</button><button data-action="review">振り返り</button><button data-action="ask">＋ 質問</button>' +
    (config.cloud ? '<button data-action="logout">ログアウト</button>' : "");
  route();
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
    if (action === "home") {
      history.pushState(null, "", "#shelf");
      await refresh();
    }
    if (action === "review") go("review");
    if (action === "addBook") editor();
    if (action === "ask") ask();
    if (action === "rest") {
      await save(button, { kind: "rest" });
      route();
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
        await api("login", data);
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
          ...(form.dataset.chapter ? { chapter: form.dataset.chapter } : {}),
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
  if (!document.hidden && ($(".hero") || $(".shelves")) && !busy) run(refresh);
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
