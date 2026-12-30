import { esc, formText } from "./dom.js";
import { day, jstDate, sessionTotals } from "./model.js";
import type { Entry, SessionInput } from "./types.js";

function duration(seconds: number) {
  return (seconds >= 3600 ? Math.floor(seconds / 3600) + "時間" : "") +
    (Math.floor(seconds / 60) % 60) + "分" + (seconds % 60 ? seconds % 60 + "秒" : "");
}

export function manualStudyForm(rows: Entry[], bookId: string | null) {
  const today = day(Date.now());
  const date = jstDate();
  const minDate = new Date((today - 365) * 86400000).toISOString().slice(0, 10);
  const totals = sessionTotals(rows, bookId);
  return `<section class="manual-study">
    ${bookId ? `<h2>この本の学習時間</h2><p>今日：${duration(totals.today)} ｜ 累計：${duration(totals.total)}</p>` : ""}
    <details><summary>${bookId ? "時間を後から記録" : "自由学習の時間を記録"}</summary>
      <form id="manual-study" data-book-id="${esc(bookId ?? "")}">
        <div class="row">
          <label>日付<input type="date" name="date" required value="${date}" min="${minDate}" max="${date}"></label>
          <label>学習時間（分）<input name="manualMinutes" type="number" inputmode="numeric" min="1" max="1440" required placeholder="15"></label>
        </div>
        <button type="submit">記録する</button>
      </form>
    </details>
  </section>`;
}

export function readManualStudy(form: HTMLFormElement): SessionInput {
  const minutes = Number(formText(form, "manualMinutes"));
  const studyDay = day(Date.parse(formText(form, "date") + "T00:00:00+09:00"));
  const today = day(Date.now());
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440 ||
      !Number.isInteger(studyDay) || studyDay > today || studyDay < today - 365)
    throw Error("日付は過去1年以内、時間は1〜1440分で入力してください。");
  return { kind: "session", bookId: form.dataset.bookId || null, method: "manual", seconds: minutes * 60, studyDay };
}
