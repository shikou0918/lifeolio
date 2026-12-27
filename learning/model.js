export const intervals = [1, 3, 7, 30];
export const day = (t) => Math.floor((t + 9 * 3600000) / 86400000);
export const monday = (d) => d - ((d + 3) % 7);
export const sample = {
  theme: "DNS キャッシュ",
  body: "DNS は名前から IP アドレスを調べる仕組みです。再帰リゾルバは、得た答えを有効期限（TTL）まで保存します。有効な答えが残っていれば、ほかのサーバーに問い合わせずに返せます。",
  diagram: { type: "dns" },
  quiz: "再帰リゾルバに有効な答えがあると、どんな通信を省けますか？",
  answer:
    "ルート、TLD、権威サーバーへの問い合わせを省けます。端末とリゾルバの通信は残ります。",
  sample: true,
};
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
export function valid(e) {
  if (
    !e ||
    !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(e.id) ||
    !Number.isSafeInteger(e.time) ||
    Math.abs(Date.now() - e.time) > 86400000
  )
    return false;
  if (e.kind === "cover")
    return str(e.parent, 36) && (e.cover === "" || coverOK(e.cover));
  if (e.kind === "book" && e.cover !== undefined && !coverOK(e.cover))
    return false;
  if (e.kind === "book") return str(e.title, 150) && !!e.title.trim();
  if (["chapter", "revision"].includes(e.kind))
    return (
      str(e.parent, 36) &&
      str(e.title, 150) &&
      !!e.title.trim() &&
      str(e.points, 5000) &&
      !!e.points.trim()
    );
  if (e.kind === "rest") return true;
  if (e.kind === "lesson")
    return source(e) && lesson(e) && typeof e.sample === "boolean" &&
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
export const answers = (rows, id) =>
  rows
    .filter(
      (x) =>
        x.kind === "study" && x.parent === id && typeof x.result === "boolean",
    )
    .sort((a, b) => a.time - b.time);
export function due(rows, id) {
  const list = answers(rows, id);
  if (!list.length) return null;
  const start = day(list[0].time);
  let i = 0;
  for (const a of list.slice(1)) if (day(a.time) >= start + intervals[i]) i++;
  return i < intervals.length ? start + intervals[i] : null;
}
export function summary(rows, now = Date.now()) {
  const today = day(now),
    week = rows.filter(
      (x) => day(x.time) >= monday(today) && day(x.time) <= today,
    );
  const studies = week.filter((x) => x.kind === "study");
  let improved = 0,
    compared = 0;
  for (const x of studies.filter((s) => s.result !== null)) {
    const list = answers(rows, x.parent),
      prior = list[list.indexOf(x) - 1];
    if (prior) {
      compared++;
      if (!prior.result && x.result) improved++;
    }
  }
  return {
    count: studies.length,
    minutes: studies.reduce((n, x) => n + x.minutes, 0),
    improved,
    compared,
    status: studies.some((x) => day(x.time) === today)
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
  const length = period === "four-weeks" ? 4 : 7;
  const start = currentMonday - (period === "four-weeks" ? 21 : 0);
  const byDay = new Map();
  for (const row of rows) {
    const date = day(row.time);
    if (date < start || date > today || !["study", "rest"].includes(row.kind))
      continue;
    const list = byDay.get(date) || [];
    list.push(row);
    byDay.set(date, list);
  }
  return Array.from({ length }, (_, i) => {
    const first = start + i * size;
    const end = first + size - 1;
    let count = 0, minutes = 0, yes = 0, no = 0;
    let studiedDays = 0, restDays = 0, missingDays = 0;
    for (let date = first; date <= Math.min(end, today); date++) {
      const records = byDay.get(date) || [];
      const studies = records.filter((row) => row.kind === "study");
      if (studies.length) {
        studiedDays++;
        for (const study of studies) {
          count++;
          minutes += study.minutes;
          if (study.result === true) yes++;
          if (study.result === false) no++;
        }
      } else if (records.some((row) => row.kind === "rest")) restDays++;
      else missingDays++;
    }
    return {
      first, end, future: first > today, studiedDays, restDays, missingDays,
      count, minutes, yes, no,
    };
  });
}
