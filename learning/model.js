export const intervals = [1, 3, 7, 30];
export const day = (t) => Math.floor((t + 9 * 3600000) / 86400000);
export const monday = (d) => d - ((d + 3) % 7);
const str = (s, n) => typeof s === "string" && s.length <= n;
export function source(s) {
  if (
    !s ||
    !str(s.question, 500) ||
    !s.question.trim() ||
    !str(s.book, 150) ||
    !str(s.note, 2000) ||
    !str(s.position, 12)
  )
    return false;
  return s.unit === ""
    ? s.position === ""
    : s.unit === "％"
      ? /^\d{1,3}(\.\d{1,2})?$/.test(s.position) && +s.position <= 100
      : ["ページ", "位置No"].includes(s.unit) && /^[1-9]\d*$/.test(s.position);
}
export function lesson(x) {
  return (
    x &&
    ["theme", "body", "quiz", "answer"].every(
      (k) => str(x[k], k === "body" ? 10000 : 500) && x[k].trim(),
    )
  );
}
export function path(d, hit) {
  if (d?.type === "dns")
    return hit
      ? ["端末", "リゾルバ", "端末"]
      : [
          "端末",
          "リゾルバ",
          "ルート",
          "リゾルバ",
          "TLD",
          "リゾルバ",
          "権威",
          "リゾルバ",
          "端末",
        ];
  if (
    d?.type === "steps" &&
    Array.isArray(d.nodes) &&
    d.nodes.length >= 2 &&
    d.nodes.length <= 6 &&
    d.nodes.every((n) => str(n, 32) && n.trim())
  )
    return d.nodes;
  return null;
}
// Constrain the structured diagram before rendering untrusted lesson data.
export function flow(d) {
  if (
    d?.type !== "flow" ||
    !Array.isArray(d.groups) ||
    d.groups.length < 2 ||
    d.groups.length > 6 ||
    !Array.isArray(d.frames) ||
    d.frames.length < 2 ||
    d.frames.length > 12
  ) return false;
  const nonempty = (value, max) => str(value, max) && !!value.trim();
  if (d.overview !== undefined &&
      (!Array.isArray(d.overview) || !d.overview.length || d.overview.length > 6 ||
        !d.overview.every((line) => nonempty(line, 420)))) return false;
  const ids = new Set();
  for (const group of d.groups) {
    if (!group || !nonempty(group.title, 80) || !Array.isArray(group.nodes) ||
        !group.nodes.length || group.nodes.length > 7) return false;
    for (const node of group.nodes) {
      if (!node || !nonempty(node.id, 40) || ids.has(node.id) ||
          !nonempty(node.label, 64) ||
          (node.detail !== undefined && !str(node.detail, 160))) return false;
      ids.add(node.id);
    }
  }
  if (d.sequence !== undefined) {
    const sequence = d.sequence;
    if (d.exchanges !== undefined || !sequence ||
        ![sequence.left, sequence.right].every((id) => ids.has(id)) ||
        sequence.left === sequence.right ||
        (sequence.applications !== undefined && (!Array.isArray(sequence.applications) ||
          sequence.applications.length !== 2 || !sequence.applications.every((id) => ids.has(id)) ||
          new Set([sequence.left, sequence.right, ...sequence.applications]).size !== 4)) ||
        !Array.isArray(sequence.messages) || sequence.messages.length !== d.frames.length ||
        !sequence.messages.every((message) => message &&
          ["left", "right"].includes(message.from) && nonempty(message.label, 64) &&
          (message.phase === undefined || nonempty(message.phase, 32)))) return false;
  }
  if (d.exchanges !== undefined) {
    const map = d.exchanges;
    if (!map || !Array.isArray(map.levels) || map.levels.length < 2 || map.levels.length > 4 ||
        d.frames.length !== map.levels.length + 3 ||
        ![map.client, map.hub, map.branch, map.service].every((id) => ids.has(id)) ||
        (map.clientStack !== undefined && (!map.clientStack ||
          ![map.clientStack.resolver, map.clientStack.kernel].every((id) => ids.has(id)) ||
          !nonempty(map.clientStack.webSocket, 34))) ||
        ![map.query, map.result, map.request].every((label) => nonempty(label, 34)) ||
        !map.levels.every((level) => level && ids.has(level.node) &&
          [level.query, level.result].every((label) => nonempty(label, 34)))) return false;
  }
  return d.frames.every((frame) =>
    frame && nonempty(frame.title, 80) && nonempty(frame.detail, 420) &&
    Array.isArray(frame.active) && frame.active.length > 0 &&
    frame.active.length <= ids.size &&
    frame.active.every((id) => ids.has(id))
  );
}
export const coverOK = (value) =>
  typeof value === "string" &&
  value.length <= 76000 &&
  /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/.test(value);
const validDate = (x) => typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x) &&
  Number.isFinite(Date.parse(x)) && new Date(x).toISOString().slice(0,10) === x;
const uuid = (x) => typeof x === "string" && /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
export function validAdvice(e) {
  const nonempty = (x,n) => str(x,n) && !!x.trim();
  return validDate(e.targetDate) && (e.bookId === null || uuid(e.bookId)) &&
    Number.isInteger(e.minutes) && e.minutes >= 0 && e.minutes <= 1440 &&
    Number.isInteger(e.sessions) && e.sessions >= 0 && e.sessions <= 30 &&
    ((e.minutes === 0) === (e.sessions === 0)) &&
    (e.progressTarget === undefined || (typeof e.progressTarget === "number" && Number.isFinite(e.progressTarget) && e.progressTarget >= 0 && e.progressTarget <= 100)) &&
    nonempty(e.feedback,600) && nonempty(e.task,500) && nonempty(e.basis,600) &&
    Array.isArray(e.basedOn) && e.basedOn.length <= 100 && e.basedOn.every(uuid) &&
    new Set(e.basedOn).size === e.basedOn.length;
}
export function validPlan(e) {
  const nonempty = (x,n) => str(x,n) && !!x.trim();
  const validUrl = (x) => {
    if (x === undefined) return true;
    if (!str(x,500)) return false;
    try { const url = new URL(x); return url.protocol === "https:" && !url.username && !url.password; }
    catch { return false; }
  };
  return nonempty(e.goal,300) && Array.isArray(e.targets) && e.targets.length >= 1 && e.targets.length <= 30 &&
    e.targets.every(t => t && nonempty(t.title,150) && validDate(t.deadline) &&
      nonempty(t.reason,500) && nonempty(t.outcome,500) && ["通読","重点章"].includes(t.scope) &&
      ["technical","parallel"].includes(t.track) && validUrl(t.url));
}
export const jstDate = (time = Date.now()) =>
  new Date(day(time) * 86400000).toISOString().slice(0, 10);

export function validMoney(e, today = jstDate()) {
  const hasOnly = (value, fields) => Object.keys(value).every((key) => fields.includes(key));
  const yen = (value) => Number.isSafeInteger(value) && value >= 0 && value <= 999999999;
  const costs = (items) => Array.isArray(items) && items.length <= 12 &&
    items.every((item) => item && hasOnly(item, ["label", "yen"]) &&
      str(item.label, 50) && item.label.trim() === item.label && item.label.length > 0 && yen(item.yen)) &&
    new Set(items.map((item) => item.label.normalize("NFKC").toLowerCase())).size === items.length;
  if (e.kind === "money-cashflow" || e.kind === "money-plan") {
    const month = (value) => typeof value === "string" && /^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(value);
    if (e.kind === "money-plan") {
      return hasOnly(e, ["kind", "id", "time", "year", "fromMonth", "income", "annual", "fixed", "variable", "saving", "reductions"]) &&
        Number.isInteger(e.year) && e.year >= 1900 && e.year <= 9999 &&
        Number.isInteger(e.fromMonth) && e.fromMonth >= 1 && e.fromMonth <= 12 &&
        yen(e.income) && [e.annual, e.fixed, e.variable, e.saving, e.reductions].every(costs) &&
        e.reductions.every(item => item.yen <= e.fixed.reduce((sum, line) => sum + line.yen, 0));
    }
    return hasOnly(e, ["kind", "id", "time", "bank", "card", "income", "overrides"]) &&
      costs(e.bank) && costs(e.card) && e.income && hasOnly(e.income, ["from", "yen", "commuteYen"]) &&
      (e.income.commuteYen === undefined || yen(e.income.commuteYen)) &&
      month(e.income.from) && yen(e.income.yen) && Array.isArray(e.overrides) && e.overrides.length <= 12 &&
      e.overrides.every((item) => item && hasOnly(item, ["month", "yen"]) && month(item.month) && yen(item.yen)) &&
      new Set(e.overrides.map((item) => item.month)).size === e.overrides.length;
  }
  if (e.kind === "money-goal") {
    const amounts = ["assetMust", "assetWant"];
    const legacyContributions = e.nisaMonthly !== undefined || e.idecoMonthly !== undefined;
    const validContributions = Object.hasOwn(e, "contributions")
      ? costs(e.contributions) && !legacyContributions
      : legacyContributions
        ? yen(e.nisaMonthly) && yen(e.idecoMonthly)
        : true;
    return hasOnly(e, ["kind", "id", "time", "year", "cashMust", "cashWant", ...amounts,
      "contributions", "nisaMonthly", "idecoMonthly"]) &&
      Number.isInteger(e.year) && e.year >= 1900 && e.year <= 9999 &&
      amounts.every((key) => yen(e[key])) &&
      validContributions &&
      e.assetMust > 0 && e.assetWant >= e.assetMust &&
      ((e.cashMust === undefined && e.cashWant === undefined) ||
        (yen(e.cashMust) && yen(e.cashWant) && e.cashMust > 0 && e.cashWant >= e.cashMust));
  }
  if (e.kind === "money-assets") {
    const amounts = ["total", "cash", "funds", "pension"];
    return hasOnly(e, ["kind", "id", "time", "checkedOn", "source", "cashPartialAsOf", ...amounts]) &&
      validDate(e.checkedOn) && e.checkedOn <= today &&
      ["bank", "money-forward", "manual"].includes(e.source) &&
      amounts.every((key) => yen(e[key])) && e.cash + e.funds + e.pension <= e.total &&
      (e.cashPartialAsOf === undefined || (validDate(e.cashPartialAsOf) && e.cashPartialAsOf < e.checkedOn));
  }
  if (e.kind === "money-budget") {
    return hasOnly(e, ["kind", "id", "time", "ideal", "limit"]) &&
      (e.ideal === null || yen(e.ideal)) && (e.limit === null || yen(e.limit)) &&
      (e.ideal === null || e.limit === null || e.ideal <= e.limit);
  }
  return hasOnly(e, ["kind", "id", "time", "month", "checkedOn", "source", "status", "cards"]) &&
    typeof e.month === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(e.month) &&
    e.month >= "1900-01" && e.month <= today.slice(0, 7) &&
    validDate(e.checkedOn) && e.checkedOn >= e.month + "-01" && e.checkedOn <= today &&
    ["bank", "money-forward", "manual"].includes(e.source) &&
    (e.status === "provisional" || (e.status === "confirmed" && e.checkedOn.slice(0, 7) > e.month)) &&
    Array.isArray(e.cards) && e.cards.length <= 30 && (e.cards.length > 0 || e.status === "confirmed") &&
    e.cards.every((item) => item && hasOnly(item, ["card", "yen"]) &&
      str(item.card, 50) && item.card.trim() === item.card && item.card.length > 0 &&
      !/[\r\n]/.test(item.card) && !/オリコ|orico/i.test(item.card.normalize("NFKC")) && yen(item.yen)) &&
    new Set(e.cards.map(({ card }) => card.normalize("NFKC").replace(/\s+/g, "").toLowerCase())).size === e.cards.length;
}

export function valid(e) {
  if (
    !e ||
    !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(e.id) ||
    !Number.isSafeInteger(e.time) ||
    Math.abs(Date.now() - e.time) > 86400000
  )
    return false;
  if (["money-month", "money-budget", "money-goal", "money-assets", "money-cashflow", "money-plan"].includes(e.kind)) return validMoney(e);
  if (e.kind === "cover")
    return str(e.parent, 36) && (e.cover === "" || coverOK(e.cover));
  if (e.kind === "book" && e.cover !== undefined && !coverOK(e.cover))
    return false;
  if (e.kind === "book") return str(e.title, 150) && !!e.title.trim();
  if (e.kind === "book-title") return str(e.parent, 36) && str(e.title, 150) && !!e.title.trim();
  if (["chapter", "revision"].includes(e.kind))
    return (
      str(e.parent, 36) &&
      str(e.title, 150) &&
      !!e.title.trim() &&
      str(e.points, 5000) &&
      !!e.points.trim()
    );
  if (e.kind === "rest") return true;
  if (e.kind === "reading-plan") return validPlan(e);
  if (e.kind === "coach-advice") return validAdvice(e);
  if (e.kind === "session")
    return (e.bookId === null || (typeof e.bookId === "string" && /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(e.bookId))) &&
      (e.method === undefined || e.method === "manual" || e.method === "timer") &&
      Number.isInteger(e.seconds) && e.seconds >= 0 && e.seconds <= 86400 &&
      Number.isInteger(e.studyDay) && e.studyDay <= day(Date.now()) && e.studyDay >= day(Date.now()) - 365;
  if (e.kind === "lesson")
    return source(e) && lesson(e) && typeof e.sample === "boolean" &&
      (e.rename === undefined || (e.rename === true && uuid(e.revisionOf))) &&
      (e.mergedFrom === undefined || (uuid(e.mergedFrom) && uuid(e.revisionOf) &&
        uuid(e.chapter) && e.mergedFrom !== e.revisionOf && e.mergedFrom !== e.id)) &&
      (e.revisionOf === undefined ||
        (/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(e.revisionOf) &&
          e.revisionOf !== e.id && flow(e.diagram)));
  return (
    e.kind === "study" &&
    typeof e.parent === "string" &&
    Number.isInteger(e.minutes) &&
    e.minutes >= 0 &&
    e.minutes <= 1440 &&
    str(e.reply, 1000) &&
    (e.result === null
      ? !e.reply
      : typeof e.result === "boolean" && !!e.reply.trim())
  );
}
export const answers = (rows, id, previousIds = []) =>
  rows
    .filter(
      (x) =>
        x.kind === "study" && (x.parent === id || previousIds.includes(x.parent)) && typeof x.result === "boolean",
    )
    .sort((a, b) => a.time - b.time);
export function due(rows, id, previousIds = []) {
  const list = answers(rows, id, previousIds);
  if (!list.length) return null;
  const start = day(list[0].time);
  let i = 0;
  for (const a of list.slice(1)) if (day(a.time) >= start + intervals[i]) i++;
  return i < intervals.length ? start + intervals[i] : null;
}
export const eventDay = (row) => row.kind === "session" ? row.studyDay : day(row.time);
const isStudy = (row) => row.kind === "study" || row.kind === "session";
const seconds = (row) => row.kind === "session" ? row.seconds : row.minutes * 60;
export const studyMinutes = (seconds) => Math.round(seconds / 6) / 10;
/** @param {{ first: number, count: number, seconds: number }[]} buckets */
export function cumulativeStudy(rows, buckets) {
  const first = buckets[0].first;
  let count = 0, totalSeconds = 0;
  for (const row of rows) {
    if (!isStudy(row) || eventDay(row) >= first) continue;
    count++;
    totalSeconds += seconds(row);
  }
  return buckets.map((bucket) => {
    count += bucket.count;
    totalSeconds += bucket.seconds;
    return { count, seconds: totalSeconds };
  });
}
export function sessionTotals(rows, bookId, now = Date.now()) {
  const records = rows.filter((row) => row.kind === "session" && row.bookId === bookId);
  return { today: records.filter((row) => eventDay(row) === day(now)).reduce((n, row) => n + row.seconds, 0),
    total: records.reduce((n, row) => n + row.seconds, 0) };
}
export function summary(rows, now = Date.now()) {
  const today = day(now),
    week = rows.filter(
      (x) => eventDay(x) >= monday(today) && eventDay(x) <= today,
    );
  const studies = week.filter(isStudy);
  let improved = 0,
    compared = 0;
  for (const x of studies.filter((s) => s.kind === "study" && typeof s.result === "boolean")) {
    const list = answers(rows, x.parent),
      prior = list[list.indexOf(x) - 1];
    if (prior) {
      compared++;
      if (!prior.result && x.result) improved++;
    }
  }
  return {
    count: studies.length,
    minutes: studyMinutes(studies.reduce((n, x) => n + seconds(x), 0)),
    improved,
    compared,
    status: studies.some((x) => eventDay(x) === today)
      ? "記録済み"
      : week.some((x) => x.kind === "rest" && day(x.time) === today)
        ? "休養"
        : "未記録",
  };
}

// Buckets count only records actually saved, in Japan time (Monday start).
// A time-only study counts even when minutes is zero; it does not count as an
// answer. A rest record is not a study, and study takes precedence on that day.
export function dashboard(rows, period = "week", now = Date.now()) {
  const today = day(now);
  const currentMonday = monday(today);
  const size = period === "four-weeks" ? 7 : 1;
  const length = period === "four-weeks" ? 4 : period === "last-30-days" ? 30 : 7;
  const rolling = period === "last-7-days" || period === "last-30-days";
  const start = rolling ? today - length + 1 : currentMonday - (period === "four-weeks" ? 21 : 0);
  const byDay = new Map();
  for (const row of rows) {
    const date = eventDay(row);
    if (date < start || date > today || !["study", "rest", "session"].includes(row.kind))
      continue;
    const list = byDay.get(date) || [];
    list.push(row);
    byDay.set(date, list);
  }
  return Array.from({ length }, (_, i) => {
    const first = start + i * size;
    const end = first + size - 1;
    let count = 0, totalSeconds = 0, yes = 0, no = 0;
    let studiedDays = 0, restDays = 0, missingDays = 0;
    for (let date = first; date <= Math.min(end, today); date++) {
      const records = byDay.get(date) || [];
      const studies = records.filter(isStudy);
      if (studies.length) {
        studiedDays++;
        for (const study of studies) {
          count++;
          totalSeconds += seconds(study);
          if (study.result === true) yes++;
          if (study.result === false) no++;
        }
      } else if (records.some((row) => row.kind === "rest")) restDays++;
      else missingDays++;
    }
    return {
      first, end, future: first > today, studiedDays, restDays, missingDays,
      count, seconds: totalSeconds, minutes: studyMinutes(totalSeconds), yes, no,
    };
  });
}
