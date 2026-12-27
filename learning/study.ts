import { api } from "./api.js";
import { element, esc, formText, view } from "./dom.js";
import { savedLessons } from "./library.js";
import { answers, day, due, path, sample, source, summary } from "./model.js";
import type {
  Book,
  Chapter,
  Config,
  Diagram,
  Entry,
  Lesson,
  LessonContent,
  LessonInput,
  ViewContext,
} from "./types.js";

type StudyContext = ViewContext & { config: () => Config; mode: () => string };

export function createStudy({
  rows,
  screen,
  go,
  run,
  save,
  config,
  mode,
}: StudyContext) {
  let current: LessonInput | Lesson | null = null;
  const date = (d: number) =>
    new Date(d * 86400000).toISOString().slice(5, 10).replace("-", "/");
  function cards(items: Lesson[]) {
    return (
      '<div class="tiles">' +
      items
        .map((x) => {
          const next = due(rows(), x.id);
          return `<button data-open="${esc(x.id)}"><small>${x.sample ? "サンプル" : "AI"} ・ ${esc(x.book || "書名なし")}</small><strong>${esc(x.theme)}</strong>${esc(x.question)}<br><small>${next === null ? (answers(rows(), x.id).length ? "復習完了" : "確認問題へ") : "復習 " + date(next)}</small></button>`;
        })
        .join("") +
      "</div>"
    );
  }
  function review() {
    const s = summary(rows()),
      items = savedLessons(rows());
    const today = day(Date.now());
    const pending = items
      .flatMap((item) => {
        const date = due(rows(), item.id);
        return date !== null && date <= today ? [{ item, date }] : [];
      })
      .sort((a, b) => a.date - b.date)
      .map(({ item }) => item);
    const target =
      pending[0] ||
      items.find((x) => !answers(rows(), x.id).length) ||
      items[0];
    screen(`<div class="card hero"><div class="tag">TODAY　/　${s.status}</div><h1>${target ? esc(target.theme) : "今日は何を知りたいですか？"}</h1>
 <p>${target ? esc(target.question) : "小さな疑問をひとつ、短い教材にしてみましょう。"}</p>
 ${target ? `<button data-open="${esc(target.id)}">${pending.length ? "復習する" : "続きを開く"} →</button>` : '<button data-action="ask">新しい質問 →</button>'}</div>
 <div class="card"><div class="tag">THIS WEEK　/　月曜始まり・日本時間</div><h2>今週の振り返り</h2>
 <div class="stats"><div><small>学習回数</small><b>${s.count} 回</b></div><div><small>合計時間</small><b>${s.minutes} 分</b></div><div><small>再挑戦で理解</small><b>${s.compared ? s.improved + " 回" : "—"}</b></div></div>
 <p>${s.count ? `今週は ${s.count} 回、学びに時間を取りました。` : "今週の記録はまだありません。"}${s.improved ? "前に難しかった問題を説明できました。" : pending.length ? "今日は復習を1問だけ試してみましょう。" : ""}</p>
 <small>再挑戦で理解 ＝ 前回「もう一度」から今回「できた」に変わった回数</small>
 ${s.status === "未記録" ? '<p><button data-action="rest">今日は休養として記録</button></p>' : ""}</div>
 <h2>教材一覧 ・ ${items.length}</h2>${items.length ? '<input id="filter" aria-label="教材を検索" placeholder="テーマ・書名・質問で検索"><div id="cards">' + cards(items) + "</div>" : ""}`);
    const filter = view.querySelector<HTMLInputElement>("#filter");
    if (filter)
      filter.oninput = () =>
        (element("#cards").innerHTML = cards(
          items.filter((x) =>
            [x.theme, x.book, x.question]
              .join(" ")
              .toLowerCase()
              .includes(filter.value.toLowerCase()),
          ),
        ));
  }
  function ask(book?: Book, chapter?: Chapter) {
    screen(`<div class="card"><div class="tag">QUESTION</div><h1>新しい質問</h1>
 <p>${config().ai ? "AI には質問とメモだけを送信します。原著は参照しません。" : "AI 未接続 ・ 質問内容にかかわらず固定の DNS サンプルを表示します。"}</p>
 <form id="ask"><label>質問<textarea name="question" rows="2" maxlength="500" required>${config().ai ? "" : "DNS キャッシュはなぜ速い？"}</textarea></label>
 <details><summary>書名・参照位置・メモ（任意）</summary><label>書名<input name="book" maxlength="150"></label><div class="row"><label>位置の種類<select name="unit"><option value="">指定なし</option><option>ページ</option><option>位置No</option><option>％</option></select></label><label>値<input name="position" inputmode="decimal" maxlength="12"></label></div><label>メモ<textarea name="note" maxlength="2000"></textarea></label></details>
 <button class="primary">${config().ai ? "AI で教材を生成" : "DNS サンプルを試す"}</button></form><div id="preview"></div></div>`);
    if (book && chapter?.id) {
      element("#ask").dataset.chapter = chapter.id;
      element<HTMLInputElement>("#ask [name=book]").value = book.title;
      element<HTMLInputElement>("#ask [name=book]").readOnly = true;
      element("#ask").insertAdjacentHTML(
        "afterbegin",
        `<p>${esc(book.title)} › ${esc(chapter.title)}</p>`,
      );
    }
    element("#ask").oninput = () => element("#preview").replaceChildren();
  }
  function diagram(d: Diagram | null | undefined, hit = false) {
    const nodes: string[] | null = path(d, hit);
    element("#diagram").innerHTML = nodes
      ? `<div class="stage">${d?.type === "dns" ? `<div class="row"><button data-action="hit" aria-pressed="${hit}">キャッシュあり</button><button data-action="miss" aria-pressed="${!hit}">キャッシュなし</button></div><p>${hit ? "有効な答えをすぐ返す ・ 追加問い合わせ 0 回" : "委任情報も未保存 ・ 追加問い合わせ 3 回"}</p>` : ""}<div class="nodes">${nodes.map((n) => '<span class="node">' + esc(n) + "</span>").join(" → ")}</div></div>`
      : "<p>図を表示できません。本文はそのまま読めます。</p>";
  }
  function detail(x: Lesson) {
    const history: Extract<Entry, { kind: "study" }>[] = answers(rows(), x.id),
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
      const chapter = rows().find(
        (c): c is Extract<Entry, { kind: "chapter" }> =>
          c.kind === "chapter" && c.id === x.chapter,
      );
      if (chapter) {
        view.insertAdjacentHTML(
          "afterbegin",
          `<a href="#book/${esc(chapter.parent)}/${esc(chapter.id)}" id="backChapter">← 章に戻る</a>`,
        );
        element("#backChapter").onclick = (e) => {
          e.preventDefault();
          go("book/" + chapter.parent + "/" + chapter.id);
        };
      }
    }
    current = x;
    diagram(x.diagram);
  }

  async function submit(form: HTMLFormElement) {
    switch (form.id) {
      case "ask": {
        const data = {
          question: formText(form, "question"),
          book: formText(form, "book"),
          unit: formText(form, "unit"),
          position: formText(form, "position"),
          note: formText(form, "note"),
        };
        if (!source(data)) {
          element<HTMLDetailsElement>("#ask details").open = true;
          throw Error(
            "質問と参照位置を確認してください。ページと位置Noは正の整数、％は0〜100です。",
          );
        }
        const content: LessonContent = config().ai
          ? await api("generate", data)
          : { ...sample, diagram: { type: "dns" } };
        current = {
          ...data,
          ...content,
          ...(form.dataset.chapter ? { chapter: form.dataset.chapter } : {}),
          kind: "lesson",
        };
        element("#preview").innerHTML =
          `<form id="save"><h2>プレビュー ・ ${esc(current.theme)}</h2><label>解説（編集可）<textarea rows="5" required maxlength="10000" name="body">${esc(current.body)}</textarea></label><label>メモから差し替え（Markdown・テキスト）<input id="file" type="file" accept=".md,.txt"></label><div id="diagram"></div><p>確認問題 ・ ${esc(current.quiz)}</p><details><summary>解答例</summary><p>${esc(current.answer)}</p></details><button class="primary">教材を保存</button></form>`;
        diagram(current.diagram);
        const file = element<HTMLInputElement>("#file");
        file.onchange = () =>
          run(async () => {
            const f = file.files?.[0];
            if (!f) return;
            if (f.size > 40000 || !/\.(md|txt)$/i.test(f.name))
              throw Error("小さな md / txt ファイルを選択してください。");
            const text = await f.text();
            if (!text.trim() || text.length > 10000)
              throw Error("1〜10000文字で入力してください。");
            element<HTMLTextAreaElement>("#save textarea").value = text;
          });
        element("#preview").scrollIntoView();
        break;
      }
      case "save":
        if (current)
          detail(
            await save(form, { ...current, body: formText(form, "body") }),
          );
        break;
      case "study": {
        if (!current || !("id" in current)) return;
        const reply = formText(form, "reply").trim();
        const result = formText(form, "result");
        if (Boolean(reply) !== Boolean(result))
          throw Error(
            "回答と自己評価を両方入力するか、両方空欄にしてください。",
          );
        const lesson = current;
        await save(form, {
          kind: "study",
          parent: lesson.id,
          minutes: Number(formText(form, "minutes")),
          reply,
          result: result ? result === "yes" : null,
        });
        detail(lesson);
        element("#mode").textContent = "学習を記録しました。";
        setTimeout(() => (element("#mode").textContent = mode()), 4000);
        break;
      }
    }
  }

  function open(id: string) {
    const lesson = savedLessons(rows()).find((item) => item.id === id);
    if (lesson) detail(lesson);
  }

  function rest(control: HTMLButtonElement) {
    return save(control, { kind: "rest" });
  }

  return {
    cards,
    review,
    ask,
    open,
    submit,
    rest,
    reset: () => {
      current = null;
    },
    toggleDiagram: (hit: boolean) => {
      if (current) diagram(current.diagram, hit);
    },
  };
}
