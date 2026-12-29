import { coachCard } from "./coach.js";
import { api } from "./api.js";
import { element, esc, formText, view } from "./dom.js";
import { dailyReadingProgress, library, savedLessons } from "./library.js";
import { answers, dashboard, day, due, flow, path, sample, source, studyMinutes, summary } from "./model.js";
import type {
  Book,
  Chapter,
  Config,
  Diagram,
  FlowDiagram,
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
  let diagramTimer: number | undefined;
  let dashboardPeriod: "last-7-days" | "last-30-days" = "last-7-days";
  function stopDiagram() {
    if (diagramTimer !== undefined) window.clearInterval(diagramTimer);
    diagramTimer = undefined;
  }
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
  function dashboardCharts() {
    const now = Date.now();
    const buckets = dashboard(rows(), dashboardPeriod, now).reverse();
    const weekdays = ["日", "月", "火", "水", "木", "金", "土"];
    const iso = (d: number) => new Date(d * 86400000).toISOString().slice(0, 10);
    const range = (bucket: (typeof buckets)[number]) =>
      date(bucket.first) + " " + weekdays[new Date(bucket.first * 86400000).getUTCDay()];
    const noRecord = (bucket: (typeof buckets)[number]) => bucket.restDays ? "休養" : "未記録";
    const scroll = buckets.length > 7 ? ' class="dash-bars dash-scroll" tabindex="0"' : ' class="dash-bars"';
    const graphs = ([
      { key: "count", title: "学習回数", unit: "回", color: "count", note: "学習を記録した回数。0分の記録も含みます。" },
      { key: "minutes", title: "学習時間", unit: "分", color: "minutes", note: "記録された時間の合計。未記録の日は集計しません。" },
    ] as const).map(({ key, title, unit, color, note }) => {
      const max = Math.max(1, ...buckets.map((bucket) => bucket[key]));
      const total = key === "minutes"
        ? studyMinutes(buckets.reduce((n, bucket) => n + bucket.seconds, 0))
        : buckets.reduce((n, bucket) => n + bucket.count, 0);
      const hasRecords = buckets.some((bucket) => bucket.count > 0);
      return `<section class="dash-chart dash-${color}" aria-label="${title}">
        <h3>${title}</h3>
        <p class="dash-total">${hasRecords ? total : "—"}<small> ${unit}</small></p>
        <ol${scroll}>
        ${buckets.map((bucket) => `<li class="dash-bucket">
          <time class="dash-date" datetime="${iso(bucket.first)}">${range(bucket)}</time>
          ${bucket.count
            ? `<progress aria-hidden="true" value="${bucket[key]}" max="${max}"></progress><strong>${bucket[key]} ${unit}</strong>`
            : `<span class="dash-no-record"></span><small>${noRecord(bucket)}</small>`}
        </li>`).join("")}</ol>
        <p class="dash-note">${note}</p>
      </section>`;
    }).join("");
    const yes = buckets.reduce((n, bucket) => n + bucket.yes, 0);
    const no = buckets.reduce((n, bucket) => n + bucket.no, 0);
    const assessed = yes + no;
    const ratio = (yes: number, no: number) => Math.round(yes / (yes + no) * 100);
    const from = iso(buckets.at(-1)!.first);
    const to = iso(buckets[0].first);
    const reading = library(rows()).flatMap((book) => {
      const observations = dailyReadingProgress(book.chapters)
        .filter(({ date }) => date >= from && date <= to);
      if (!observations.length) return [];
      return [`<section class="dash-chart">
        <h4><a href="#book/${esc(book.id)}">${esc(book.title)}</a></h4>
        <ul class="reading-days">${observations.map(({ date, rate }) =>
          `<li><time datetime="${date}">${date}</time><strong>${rate}%</strong></li>`
        ).join("")}</ul>
      </section>`];
    });
    return `<div class="dash-grid">${graphs}
      <section class="dash-chart dash-understanding" aria-label="理解の自己評価">
        <h3>理解の自己評価</h3>
        <p class="dash-total">${assessed ? ratio(yes, no) + "%" : "—"}</p>
        <small class="dash-breakdown">${assessed ? `できた ${yes}件 / 評価 ${assessed}件` : "まだ評価の記録がありません"}</small>
        <ol${scroll}>
        ${buckets.map((bucket) => `<li class="dash-bucket">
          <time class="dash-date" datetime="${iso(bucket.first)}">${range(bucket)}</time>
          ${bucket.yes + bucket.no
            ? `<progress aria-hidden="true" value="${bucket.yes}" max="${bucket.yes + bucket.no}"></progress><strong>${bucket.yes}/${bucket.yes + bucket.no} 件</strong>`
            : `<span class="dash-no-record"></span><small>${bucket.count ? "未評価" : noRecord(bucket)}</small>`}
        </li>`).join("")}</ol>
        <p class="dash-note">「できた」の件数 ÷ 自己評価した件数。時間だけの記録は除外します。能力の客観評価ではありません。</p>
      </section></div>
      <section class="dash-reading">
        <h3>日別の読書進捗</h3>
        <p class="dash-note">書籍ごとに、その日の最後に確認した累積の進捗率を表示します。</p>
        ${reading.length ? `<div class="dash-grid">${reading.join("")}</div>` : '<p>この期間に読書進捗の記録はありません。</p>'}
      </section>`;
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
    screen(`${coachCard(rows())}<div class="card hero"><div class="tag">TODAY　/　${s.status}</div><h1>${target ? esc(target.theme) : "今日は何を知りたいですか？"}</h1>
 <p>${target ? esc(target.question) : "小さな疑問をひとつ、短い教材にしてみましょう。"}</p>
 ${target ? `<button data-open="${esc(target.id)}">${pending.length ? "復習する" : "続きを開く"} →</button>` : '<button data-action="ask">新しい質問 →</button>'}</div>
 <div class="card"><div class="tag">THIS WEEK　/　月曜始まり・日本時間</div><h2>今週の振り返り</h2>
 <div class="stats"><div><small>学習回数</small><b>${s.count} 回</b></div><div><small>合計時間</small><b>${s.minutes} 分</b></div><div><small>再挑戦で理解</small><b>${s.compared ? s.improved + " 回" : "—"}</b></div></div>
 <p>${s.count ? `今週は ${s.count} 回、学びに時間を取りました。` : "今週の記録はまだありません。"}${s.improved ? "前に難しかった問題を説明できました。" : pending.length ? "今日は復習を1問だけ試してみましょう。" : ""}</p>
 <small>再挑戦で理解 ＝ 前回「もう一度」から今回「できた」に変わった回数</small>
 ${s.status === "未記録" ? '<p><button data-action="rest">今日は休養として記録</button></p>' : ""}</div>
 <section id="dashboard" class="card learning-dashboard">
   <div class="dash-heading"><div><div class="tag">LEARNING JOURNEY</div><h2>学習の推移</h2></div>
     <div class="dash-range" role="group" aria-label="集計の期間">
       <button type="button" data-dash-period="last-7-days" aria-pressed="${dashboardPeriod === "last-7-days"}">直近7日</button>
       <button type="button" data-dash-period="last-30-days" aria-pressed="${dashboardPeriod === "last-30-days"}">直近30日</button>
     </div>
   </div>
   <p class="dash-note">今日を含む日本時間の日別集計。新しい日付から表示します。</p>
   <div id="dashboard-charts">${dashboardCharts()}</div>
 </section>
 <h2>教材一覧 ・ ${items.length}</h2>${items.length ? '<input id="filter" aria-label="教材を検索" placeholder="テーマ・書名・質問で検索"><div id="cards">' + cards(items) + "</div>" : ""}`);
    const dashboardElement = element("#dashboard");
    dashboardElement.onclick = (event) => {
      const button = event.target instanceof Element
        ? event.target.closest<HTMLButtonElement>("button[data-dash-period]")
        : null;
      if (!button) return;
      event.preventDefault();
      event.stopPropagation();
      dashboardPeriod = button.dataset.dashPeriod === "last-30-days" ? "last-30-days" : "last-7-days";
      dashboardElement.querySelectorAll<HTMLButtonElement>("button[data-dash-period]").forEach((item) => {
        item.setAttribute("aria-pressed", String(item.dataset.dashPeriod === dashboardPeriod));
      });
      element("#dashboard-charts").innerHTML = dashboardCharts();
    };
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
    element("#ask").oninput = () => {
      stopDiagram();
      element("#preview").replaceChildren();
    };
  }
  function exchangeMap(d: FlowDiagram) {
    const map = d.exchanges!;
    const nodes = new Map(d.groups.flatMap((group) => group.nodes.map((node) => [node.id, node] as const)));
    const stack = map.clientStack;
    const offset = stack ? 180 : 0;
    const height = 172 + offset + map.levels.length * 91;
    const hubX = stack ? 40 : 20;
    const hubWidth = stack ? 242 : 205;
    const hubRight = hubX + hubWidth + 4;
    const labelX = hubRight + 24;
    const replyStep = map.levels.length + 1;
    const webStep = replyStep + 1;
    const stepNumbers = Array.from("①②③④⑤⑥⑦");
    const box = (id: string, x: number, y: number, width: number, boxHeight: number, extra?: string) => {
      const node = nodes.get(id)!;
      return `<g class="exchange-node"><rect x="${x}" y="${y}" width="${width}" height="${boxHeight}" rx="10"/>
        <text x="${x + 12}" y="${y + 23}">${esc(node.label)}</text>
        ${node.detail ? `<text class="exchange-detail" x="${x + 12}" y="${y + 43}">${esc(node.detail)}</text>` : ""}
        ${extra ? `<text class="exchange-detail" x="${x + 12}" y="${y + 60}">${esc(extra)}</text>` : ""}</g>`;
    };
    const arrow = (step: number, path: string, label: string, x: number, y: number) =>
      `<g class="exchange-arrow" data-exchange-step="${step}">
        <path d="${path}" marker-end="url(#exchange-tip)"/>
        <text x="${x}" y="${y}">${stepNumbers[step]}${label ? " " + esc(label) : ""}</text></g>`;
    const client = stack ? `
      <rect class="exchange-boundary" x="12" y="12" width="288" height="291" rx="12"/>
      <text class="exchange-heading" x="40" y="32">Mac｜端末内</text>
      ${box(map.client, 40, 42, 242, 52)}
      ${box(stack.resolver, 40, 131, 242, 52)}
      ${box(stack.kernel, 40, 220, 242, 72, stack.webSocket)}
      ${arrow(0, "M62 97 V128", "ホスト名", 104, 113)}
      ${arrow(replyStep, "M88 128 V97", "IPアドレス", 192, 113)}
      ${arrow(0, "M62 186 V217", "DNS質問", 104, 202)}
      ${arrow(replyStep, "M88 217 V186", "DNS応答", 192, 202)}
      ${arrow(0, "M62 295 V348", map.query, 104, 317)}
      ${arrow(replyStep, "M88 348 V295", map.result, 104, 338)}
      ${arrow(webStep, "M36 68 H24 V273 H37", "", 6, 212)}
      ${arrow(webStep, "M286 273 H546", map.request, 314, 263)}
      ${box(map.service, 550, 239, 240, 65)}`
      : `${box(map.client, 20, 25, 205, 65)}
      ${box(map.service, 550, 25, 240, 65)}
      ${arrow(0, "M44 93 V168", map.query, 100, 115)}
      ${arrow(replyStep, "M88 168 V93", map.result, 100, 151)}
      ${arrow(webStep, "M229 60 H546", map.request, 257, 49)}`;
    return `<p class="exchange-scroll-hint">スマートフォンでは図の中を横にスクロールできます。</p>
      <div class="exchange-scroll" tabindex="0" role="region" aria-label="DNSの階層と往復通信の全体図">
      <svg class="exchange-map" viewBox="0 0 820 ${height}" role="img" aria-labelledby="exchange-title exchange-desc">
        <title id="exchange-title">名前解決の階層と往復通信</title>
        <desc id="exchange-desc">${esc(d.frames.map((frame) => frame.detail).join(" "))}</desc>
        <defs><marker id="exchange-tip" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="9" markerHeight="9" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L8 4L0 8Z"/></marker></defs>
        <text class="exchange-heading" x="550" y="${156 + offset}">DNSの階層</text>
        <path class="exchange-tree" transform="translate(0 ${offset})" d="M720 206 H762 V271 ${map.levels.slice(1).map((_, index) => `M635 ${232 + 91 * index} V${271 + 91 * index}`).join(" ")}"/>
        ${client}
        ${box(map.hub, hubX, 171 + offset, hubWidth, height - offset - 187)}
        ${map.levels.map((level, index) => box(level.node, 550, 180 + offset + index * 91, 170, 52)).join("")}
        ${box(map.branch, 733, 271 + offset, 69, 52)}
        ${map.levels.map((level, index) => {
          const y = 196 + offset + index * 91;
          return arrow(index + 1, `M${hubRight} ${y} H546`, level.query, labelX, y - 8) +
            arrow(index + 1, `M546 ${y + 25} H${hubRight}`, level.result, labelX, y + 19);
        }).join("")}
      </svg></div>
      <p class="flow-legend"><span>➝</span> 番号付き矢印＝通信 ｜ 灰色の線＝階層・委任の関係 ｜ 太線＝現在のステップ</p>`;
  }

  function animatedDiagram(d: FlowDiagram) {
    const container = element("#diagram");
    let step = 0;
    const n = d.frames.length;
    container.innerHTML = `<section class="flow-stage" aria-label="境界と処理の図解">
      <h2>図解：処理の流れ</h2>
      ${d.overview
        ? `<ul class="flow-instruction" aria-label="通信経路の全体像">${d.overview.map((line) => `<li>${esc(line)}</li>`).join("")}</ul>`
        : '<p class="flow-instruction">枠は担当範囲です。番号とハイライトを追って、通信の流れを確認しましょう。</p>'}
      <div class="flow-caption" role="status" aria-live="polite">
        <small class="flow-count"></small><strong class="flow-title"></strong><p class="flow-detail"></p>
      </div>
      <div class="flow-controls" aria-label="アニメーション操作">
        <button type="button" data-flow="play">▶ 再生</button>
        <button type="button" data-flow="prev">← 前へ</button>
        <button type="button" data-flow="next">次へ →</button>
        <button type="button" data-flow="reset">最初から</button>
      </div>
      <progress class="flow-progress" aria-label="図解の進捗" value="1" max="${n}"></progress>
      ${d.exchanges ? exchangeMap(d) : `<div class="flow-groups">${d.groups.map((g, i) =>
        `<section class="flow-group tone-${i}" aria-label="${esc(g.title)}"><h3>${esc(g.title)}</h3><ol>${g.nodes.map((node) =>
          `<li class="flow-node" data-flow-id="${esc(node.id)}"><strong>${esc(node.label)}</strong>${node.detail ? `<small>${esc(node.detail)}</small>` : ""}</li>`
        ).join("")}</ol></section>`
      ).join(d.overview ? "" : '<div class="flow-connector" aria-label="双方向のやり取り"><span aria-hidden="true">⇄</span></div>')}</div>
      <p class="flow-legend"><span>●</span> ハイライト＝現在の処理に関係する場所${d.overview ? "" : " ｜ ⇄ 双方向のやり取り"}</p>`}
    </section>`;
    const controls = container.querySelector<HTMLElement>(".flow-controls")!;
    const find = (name: string) => controls.querySelector<HTMLButtonElement>(`[data-flow="${name}"]`)!;
    const play = find("play");
    function paint() {
      const frame = d.frames[step];
      container.querySelector<HTMLElement>(".flow-count")!.textContent = `${step + 1} / ${n}`;
      container.querySelector<HTMLElement>(".flow-title")!.textContent = frame.title;
      container.querySelector<HTMLElement>(".flow-detail")!.textContent = frame.detail;
      container.querySelector<HTMLProgressElement>("progress")!.value = step + 1;
      container.querySelectorAll("[data-exchange-step]").forEach((edge) =>
        edge.classList.toggle("exchange-active", edge.getAttribute("data-exchange-step") === String(step)),
      );
      const nodes = container.querySelectorAll<HTMLElement>("[data-flow-id]");
      nodes.forEach((node) => node.classList.remove("flow-pulse"));
      // Restart a short highlight sequence per frame, respecting the
      // order in the lesson data rather than the position of the cards.
      void container.offsetWidth;
      nodes.forEach((node) => {
        const index = frame.active.indexOf(node.dataset.flowId!);
        const active = index !== -1;
        node.classList.toggle("flow-active", active);
        if (active) {
          node.setAttribute("aria-current", "step");
          node.style.animationDelay = `${Math.min(index * 130, 1430)}ms`;
          if (diagramTimer !== undefined) node.classList.add("flow-pulse");
        } else node.removeAttribute("aria-current");
      });
      find("prev").disabled = step === 0;
      find("next").disabled = step === n - 1;
      play.textContent = diagramTimer !== undefined ? "Ⅱ 一時停止" : step === n - 1 ? "▶ もう一度再生" : "▶ 再生";
    }
    controls.onclick = (event) => {
      const button = event.target instanceof Element ? event.target.closest("button[data-flow]") as HTMLButtonElement | null : null;
      if (!button) return;
      event.preventDefault();
      event.stopPropagation();
      const action = button.dataset.flow;
      if (action === "play") {
        if (diagramTimer !== undefined) stopDiagram();
        else {
          if (step === n - 1) step = 0;
          diagramTimer = window.setInterval(() => {
            if (!container.isConnected || !controls.isConnected) return stopDiagram();
            step = Math.min(step + 1, n - 1);
            if (step === n - 1) stopDiagram();
            paint();
          }, 2400);
        }
      } else {
        stopDiagram();
        if (action === "prev") step = Math.max(step - 1, 0);
        if (action === "next") step = Math.min(step + 1, n - 1);
        if (action === "reset") step = 0;
      }
      paint();
    };
    paint();
  }
  function diagram(d: Diagram | null | undefined, hit = false) {
    stopDiagram();
    if (d?.type === "flow" && flow(d)) return animatedDiagram(d);
    const nodes: string[] | null = path(d, hit);
    element("#diagram").innerHTML = nodes
      ? `<div class="stage">${d?.type === "dns" ? `<div class="row"><button data-action="hit" aria-pressed="${hit}">キャッシュあり</button><button data-action="miss" aria-pressed="${!hit}">キャッシュなし</button></div><p>${hit ? "有効な答えをすぐ返す ・ 追加問い合わせ 0 回" : "委任情報も未保存 ・ 追加問い合わせ 3 回"}</p>` : ""}<div class="nodes">${nodes.map((n) => '<span class="node">' + esc(n) + "</span>").join(" → ")}</div></div>`
      : "<p>図を表示できません。本文はそのまま読めます。</p>";
  }
  function detail(x: Lesson) {
    const history: Extract<Entry, { kind: "study" }>[] = answers(rows(), x.id),
      last = history.at(-1);
    screen(`<div class="card"><div class="tag">${x.sample ? "DNS サンプル" : "AI 生成"} ・ ${esc(x.book)} ${esc(x.unit)} ${esc(x.position)}</div><h1>${esc(x.theme)}</h1><p>${esc(x.question)}</p><div id="diagram"></div><div class="prose">${esc(x.body)}</div><p>${esc(x.note)}</p></div>
 <div class="card"><h2>確認問題</h2><p>${esc(x.quiz)}</p>
 <form id="study"><label>自分の言葉で回答<textarea name="reply" maxlength="1000"></textarea></label>
 <details><summary>解答例を見る</summary><p>${esc(x.answer)}</p></details>
 <div class="row"><label>自己評価<select name="result"><option value="">時間のみ記録</option><option value="yes">できた</option><option value="no">もう一度</option></select></label><label>学習時間（分）<input required name="minutes" type="number" min="0" max="1440" placeholder="0〜1440"></label></div>
 <p class="dash-note">タイマーで同じ時間を計測している場合は、重複を避けるためここには0分を入力してください。</p>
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
    return Boolean(lesson);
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
      stopDiagram();
      current = null;
    },
    toggleDiagram: (hit: boolean) => {
      if (current) diagram(current.diagram, hit);
    },
  };
}
