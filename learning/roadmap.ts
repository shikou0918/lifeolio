import { coachCard } from "./coach.js";
import { esc } from "./dom.js";
import { library, readingProgress } from "./library.js";
import { validPlan } from "./model.js";
import type { Entry, ReadingTarget } from "./types.js";

const jstDate = () => new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
export function readingRoadmap(rows: Entry[]) {
  const plans = rows.filter(x => x.kind === "reading-plan" && validPlan(x))
    .sort((a,b) => b.time - a.time || b.id.localeCompare(a.id));
  const plan = plans[0];
  if (!plan || plan.kind !== "reading-plan") return `<section class="card reading-roadmap"><div class="tag">READING PLAN</div><h1>読書計画</h1><p>次に読みたい本と読了目安を、目標に合わせて決めましょう。</p><a href="#shelf">← 本棚</a></section>`;
  const books = library(rows);
  const normalize = (s: string) => s.normalize("NFKC").replace(/\s+/g, "");
  const render = (target: ReadingTarget, index: number) => {
    const book = books.find(b => !b.derived && normalize(b.title) === normalize(target.title));
    const progress = book && readingProgress(book.chapters);
    const done = progress === 100;
    return `<article class="plan-target card">
      <div class="plan-target-top"><span class="tag">${target.track === "parallel" ? "並行読書" : String(index + 1).padStart(2,"0")+" / READING"}</span>
      <span class="plan-deadline">${esc(target.deadline.replaceAll("-","/"))} まで ・ ${esc(target.scope)}</span></div>
      <h3>${esc(target.title)}</h3>
      <p><strong>推薦理由：</strong>${esc(target.reason)}</p>
      <p><strong>読んだらできること：</strong>${esc(target.outcome)}</p>
      <div class="plan-target-progress">${typeof progress === "number" ? `<progress value="${progress}" max="100" aria-label="読書進捗"></progress><strong>${progress}%${done ? " ・ 読了" : ""}</strong>` : '<span>読書進捗未記録</span>'}
      ${!done && target.deadline < jstDate() ? '<small>目安を見直す</small>' : ""}
      </div>
      <div class="plan-links">${book ? `<a href="#book/${esc(book.id)}">本棚で開く →</a>` : '<span>本棚未登録・推薦候補</span>'}
      ${target.url ? `<a href="${esc(target.url)}" target="_blank" rel="noopener noreferrer">書籍情報 ↗</a>` : ""}</div>
    </article>`;
  };
  const technical = plan.targets.filter(t => t.track === "technical");
  const parallel = plan.targets.filter(t => t.track === "parallel");
  return `<section class="reading-roadmap">
    <div class="card plan-hero"><div class="tag">READING PLAN</div><h1>目標から逆算した読書計画</h1>
    <p>${esc(plan.goal)}</p><small>期限は読了の目安。実務や学習ペースに合わせて調整しよう。</small></div>
    ${coachCard(rows)}
    <h2>技術・実務の読書順</h2><div class="plan-grid">${technical.map(render).join("")}</div>
    ${parallel.length ? `<h2>並行読書</h2><div class="plan-grid">${parallel.map(render).join("")}</div>` : ""}</section>`;
}
