import { examples } from "./examples.js";
import { bindLookup, coverPicker, readCover } from "./covers.js";
import { element, esc, formText, view } from "./dom.js";
import {
  chapterHeading,
  library,
  progressDate,
  readingProgress,
  savedLessons,
} from "./library.js";
import { manualStudyForm } from "./manual-study.js";
import { coverOK } from "./model.js";
import type { Book, Chapter, Lesson, ViewContext } from "./types.js";

type BookshelfContext = ViewContext & {
  cards: (items: Lesson[]) => string;
  cloud: () => boolean;
  route: () => void;
};

export function createBookshelf({
  rows,
  screen,
  go,
  run,
  save,
  cards,
  cloud,
  route,
}: BookshelfContext) {
  let chapterScrollHash: string | null = null;
  let showExamples = false;
  function shelf() {
    const books = library(rows());
    const list: Book[] = books.length ? books : showExamples ? examples : [];
    const loose = savedLessons(rows()).filter(
      (x) => !x.book.trim() && !x.chapter,
    );
    screen(`<div class="shelf-head"><div><div class="tag">MY LIBRARY</div><h1>読んでいる本</h1></div><button class="primary" data-action="addBook">＋ 本を追加</button></div>
 <p class="roadmap-shortcut"><a href="#roadmap">📚 今後読む本・読了目安 →</a></p>
 <div class="shelf-tools"><small>${books.length ? "全" : showExamples ? "サンプル " : "登録済み "}${list.length}冊</small>
 <div role="group" aria-label="本の並べ方"><button data-layout="covers">表紙</button><button data-layout="spines">背表紙</button></div></div>
 ${books.length ? "" : `<div class="card shelf-empty"><p>${showExamples ? "サンプル本を表示しています。" : "登録した本はまだありません。"}</p><button type="button" data-show-examples>${showExamples ? "サンプルを隠す" : "サンプル本を見る"}</button></div>`}
 <div class="shelves">${list
   .map((b, i) => {
     const rate = readingProgress(b.chapters);
     const progress = rate === undefined ? "" : `${rate}%`;
     const chapterCount = b.chapters.filter(
       (chapter) => !progressDate(chapter),
     ).length;
     return `<a class="volume tone${i % 4}" href="#book/${esc(b.id)}" title="${esc(b.title)}" aria-label="${esc(b.title)} ・ ${chapterCount}章${progress ? " ・ 読書進捗 " + progress : ""}">
 <div class="jacket"><small>LIFEOLIO</small><strong>${esc(b.title)}</strong><span aria-hidden="true"></span><em>${chapterCount}章</em>${coverOK(b.cover) ? `<img class="real-cover" alt="" src="${b.cover}">` : ""}${progress ? `<b class="reading-progress">${progress}</b>` : ""}</div></a>`;
   })
   .join("")}</div>
 ${loose.length ? '<h2>書名のない教材</h2><div id="cards">' + cards(loose) + "</div>" : ""}`);
    const examplesButton = view.querySelector<HTMLButtonElement>("[data-show-examples]");
    if (examplesButton) examplesButton.onclick = () => {
      showExamples = !showExamples;
      shelf();
    };
    const layout = (value: string) => {
      element(".shelves").classList.toggle("spines", value === "spines");
      for (const button of view.querySelectorAll<HTMLButtonElement>(
        "[data-layout]",
      )) {
        button.setAttribute(
          "aria-pressed",
          String(button.dataset.layout === value),
        );
      }
    };
    layout(localStorage.getItem("book-layout") || "covers");
    for (const button of view.querySelectorAll<HTMLButtonElement>(
      "[data-layout]",
    ))
      button.onclick = () => {
        const value = button.dataset.layout ?? "covers";
        layout(value);
        localStorage.setItem("book-layout", value);
      };
  }
  function openBook(id: string, index?: string, focusPoints = false) {
    const book: Book | undefined =
      library(rows()).find((b) => b.id === id) ||
      examples.find((b) => b.id === id);
    if (!book) return shelf();
    const progressNotes = book.chapters.filter(progressDate);
    const chapters = book.chapters.filter((chapter) => !progressDate(chapter));
    const requested =
      index === undefined
        ? undefined
        : book.chapters.find((c) => c.id === index) ||
          book.chapters[Number(index)];
    const requestedProgress = requested && progressDate(requested);
    const chosen = (requestedProgress ? undefined : requested) || chapters[0];
    const heading = chosen
      ? chapterHeading(chosen, chapters.indexOf(chosen))
      : null;
    const rate = readingProgress(progressNotes);
    const demo = examples.some((example) => example === book);
    const base = "#book/" + esc(book.id);
    screen(`<a class="back" href="#shelf">← 本棚</a><h1>${esc(book.title)}</h1>
 ${!cloud() && !demo && !book.derived ? `<div data-book-timer hidden><button type="button" data-timer-action="start" data-book-id="${esc(book.id)}">▶ この本で学習開始</button></div>${manualStudyForm(rows(), book.id)}` : ""}
 ${
   progressNotes.length
     ? `<details ${requestedProgress ? "open" : ""}><summary>読書進捗${rate === undefined ? "" : ` ${rate}%`}</summary>
 ${progressNotes
   .map(
     (
       note,
     ) => `<section><h3>${esc(note.title)}</h3><ul>${note.points.map((point) => `<li>${esc(point)}</li>`).join("")}</ul>
 <button data-edit-progress="${esc(note.id)}">進捗メモを編集</button></section>`,
   )
   .join("")}</details>`
     : ""
 }
 ${!demo && !book.derived ? `<details><summary>書籍情報を編集</summary>
 <form id="bookTitleEdit"><label>書名<input required name="title" maxlength="150" value="${esc(book.title)}"></label><button class="primary">書名を保存</button></form>
 <form id="coverEdit"><h2>表紙</h2>${coverPicker}<div class="row"><button class="primary">表紙を保存</button>${book.cover ? '<button value="reset">標準の装丁に戻す</button>' : ""}</div></form></details>` : ""}
 <div class="reader"><aside><h2>目次</h2>${chapters
   .map((c, i) => {
     const { label, title } = chapterHeading(c, i);
     return `<a href="${base}/${esc(c.id ?? i)}" ${c === chosen ? 'aria-current="page"' : ""}><small>${esc(label)}</small>${esc(title)}</a>`;
   })
   .join("")}
 ${!demo && !book.derived ? '<button id="addChapter">＋ 章を追加</button>' : ""}</aside>
 <article class="card">${
   chosen && heading
     ? `<div class="tag">${demo ? "サンプル ・ " : ""}${esc(heading.label)}</div><h2>${esc(heading.title)}</h2>
 ${chosen.summary ? `<p>${esc(chosen.summary)}</p>` : ""}
 <h3 id="chapter-points" tabindex="-1">この章のポイント</h3><ol class="keypoints">${chosen.points.map((p) => "<li>" + esc(p) + "</li>").join("")}</ol>
 ${chosen.hint ? `<p class="hint">${esc(chosen.hint)}</p>` : ""}
 ${chosen.items?.length ? "<h3>関連教材</h3>" + cards(chosen.items) : ""}
 ${!demo && !chosen.derived ? '<div class="row"><button id="editChapter">要点を編集</button></div>' : ""}`
     : "<h2>最初の章を追加しましょう</h2><p>章のタイトルと覚えておきたいことを入力できます。</p>"
 }</article></div>`);
    // Only a deliberate chapter selection scrolls, not a reload or a direct link.
    const shouldScroll = focusPoints || chapterScrollHash === location.hash;
    chapterScrollHash = null;
    for (const link of view.querySelectorAll<HTMLAnchorElement>(".reader aside a")) {
      link.onclick = (event) => {
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        chapterScrollHash = link.hash;
        go(link.hash.slice(1));
      };
    }
    if (shouldScroll) {
      const points = view.querySelector<HTMLElement>("#chapter-points");
      requestAnimationFrame(() => {
        if (!points?.isConnected) return;
        points.focus({ preventScroll: true });
        points.scrollIntoView({
          block: "start",
          behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
        });
      });
    }
    const coverEdit = view.querySelector<HTMLFormElement>("#coverEdit");
    if (coverEdit) {
      bindLookup(book.title);
      coverEdit.onsubmit = (e) => {
        e.preventDefault();
        e.stopPropagation();
        const reset =
          e.submitter instanceof HTMLButtonElement &&
          e.submitter.value === "reset";
        run(async () => {
          const cover = reset ? "" : await readCover();
          if (cover === undefined) throw Error("表紙画像を選んでください。");
          await save(coverEdit, { kind: "cover", parent: book.id, cover });
          go("shelf");
        });
      };
    }
    const bookTitleEdit = view.querySelector<HTMLFormElement>("#bookTitleEdit");
    if (bookTitleEdit) bookTitleEdit.onsubmit = (event) => {
      event.preventDefault();
      event.stopPropagation();
      run(async () => {
        const title = formText(bookTitleEdit, "title").trim();
        if (!title) throw Error("書名を入力してください。");
        await save(bookTitleEdit, { kind: "book-title", parent: book.id, title });
        go("book/" + book.id);
      });
    };
    const addChapter = view.querySelector<HTMLButtonElement>("#addChapter");
    if (addChapter) addChapter.onclick = () => editor(book);
    for (const button of view.querySelectorAll<HTMLButtonElement>(
      "[data-edit-progress]",
    ))
      button.onclick = () =>
        editor(
          book,
          progressNotes.find((note) => note.id === button.dataset.editProgress),
        );
    const editChapter = view.querySelector<HTMLButtonElement>("#editChapter");
    if (editChapter) editChapter.onclick = () => editor(book, chosen);
  }
  function editor(book?: Book, chapter?: Chapter) {
    screen(
      `<div class="card"><a href="#shelf" id="cancel">← 戻る</a><h1>${book ? esc(book.title) : "本を追加"}</h1><form id="editor"><label>${book ? "章のタイトル" : "書名"}<input required name="title" maxlength="150" value="${esc(chapter?.title)}"></label>${book ? `<label>この章のポイント（1行に1つ）<textarea name="points" required rows="6" maxlength="5000">${esc(chapter?.points.join("\n"))}</textarea></label>` : coverPicker}<button class="primary">保存</button></form></div>`,
    );
    element("#cancel").onclick = (e) => {
      e.preventDefault();
      route();
    };
    if (!book) bindLookup();
    element("#editor input").focus();
    const form = element<HTMLFormElement>("#editor");
    form.onsubmit = (e) => {
      e.preventDefault();
      e.stopPropagation();
      run(async () => {
        const title = formText(form, "title").trim();
        const points = formText(form, "points");
        if (!title || (book && !points.trim()))
          throw Error("空白だけでは登録できません。");
        const saved = book
          ? await save(form, {
              title,
              points,
              kind: chapter ? "revision" : "chapter",
              parent: chapter?.id ?? book.id,
            })
          : await save(form, { kind: "book", title, cover: await readCover() });
        go(
          "book/" +
            (book?.id ?? saved.id) +
            (book ? "/" + (chapter?.id ?? saved.id) : ""),
        );
      });
    };
  }
  return { shelf, openBook, editor };
}
