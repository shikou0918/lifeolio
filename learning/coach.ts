import { esc } from "./dom.js";
import { validAdvice } from "./model.js";
import type { Entry } from "./types.js";

export function coachCard(rows: Entry[]) {
  const advice = rows.filter(x => x.kind === "coach-advice" && validAdvice(x))
    .sort((a,b) => b.time - a.time || b.id.localeCompare(a.id))[0];
  if (!advice || advice.kind !== "coach-advice") return "";
  const book = rows.find(x => x.kind === "book" && x.id === advice.bookId);
  const title = book?.kind === "book" ? book.title : "学習";
  const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0,10);
  const when = advice.targetDate < today ? "過去の提案" : advice.targetDate === today ? "今日の提案" : "次の学習日";
  const duration = advice.minutes ? `${advice.minutes} 分` : "休養";
  return `<section class="card coach-card" aria-label="ぽこの学習提案">
    <div class="coach-top"><span class="tag">🐾 ぽこの次の一歩</span><small>${esc(advice.targetDate.replaceAll("-","/"))} ・ ${when}</small></div>
    <h2>${esc(title)}</h2>
    <p class="coach-feedback">${esc(advice.feedback)}</p>
    <div class="coach-stats">
      <div><small>学習時間の目安</small><strong>${duration}</strong></div>
      <div><small>学習回数の目安</small><strong>${advice.sessions} 回</strong></div>
      ${advice.progressTarget === undefined ? "" : `<div><small>読書進捗の目安</small><strong>${advice.progressTarget}%</strong></div>`}
    </div>
    <h3>やってみること</h3><p>${esc(advice.task)}</p>
    <details><summary>提案の根拠</summary><p>${esc(advice.basis)}</p></details>
    ${book?.kind === "book" ? `<p><a href="#book/${esc(book.id)}">本を開く →</a></p>` : ""}
    <small>これは目標の提案。実際の学習時間・読書進捗とは別の記録です。</small></section>`;
}
