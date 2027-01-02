import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { day, jstDate, valid } from "../dist/learning/model.js";

const monthBefore = (month, offset) => {
  const date = new Date(`${month}-15T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() - offset);
  return date.toISOString().slice(0, 7);
};

export function mockEvents(now = Date.now()) {
  const today = jstDate(now);
  const currentMonth = today.slice(0, 7);
  const bookId = randomUUID();
  const chapterId = randomUUID();
  const lessonId = randomUUID();
  const sessionIds = [randomUUID(), randomUUID(), randomUUID()];
  const entry = (kind, fields = {}) => ({ id: randomUUID(), time: now, kind, ...fields });
  const sessions = [
    { id: sessionIds[0], time: now, kind: "session", bookId, method: "manual", seconds: 1500, studyDay: day(now) - 2 },
    { id: sessionIds[1], time: now, kind: "session", bookId, method: "manual", seconds: 2100, studyDay: day(now) - 1 },
    { id: sessionIds[2], time: now, kind: "session", bookId: null, method: "manual", seconds: 900, studyDay: day(now) },
  ];
  const events = [
    entry("book", { id: bookId, title: "時間を味方にする方法" }),
    entry("chapter", { id: chapterId, parent: bookId, title: "小さく始める", points: "行動を小さくする\n続けるきっかけを決める" }),
    entry("chapter", { parent: bookId, title: `読書進捗（${today}）`, points: "進捗率：42%" }),
    entry("lesson", {
      id: lessonId, question: "小さな行動が続けやすいのはなぜ？", book: "時間を味方にする方法",
      unit: "", position: "", note: "", theme: "行動を小さくする",
      body: "始めるときの負担を小さくすると、実行に移しやすくなります。",
      quiz: "新しい習慣を始めるとき、何を小さくできますか？",
      answer: "最初の行動や必要な時間を小さくできます。", diagram: { type: "steps", nodes: ["きっかけ", "小さな行動", "振り返り"] },
      sample: true, chapter: chapterId,
    }),
    ...sessions,
    entry("study", { parent: lessonId, minutes: 8, reply: "一度に全部ではなく、まず数分から始める。", result: true }),
    entry("reading-plan", { goal: "気になる分野を少しずつ学ぶ", targets: [
      { title: "時間を味方にする方法", deadline: today, reason: "日々の時間を見直す", outcome: "続けられる小さな行動を考えられる", scope: "重点章", track: "technical" },
      { title: "架空の並行読書", deadline: today, reason: "興味を広げる", outcome: "学びたいテーマを選べる", scope: "通読", track: "parallel" },
    ] }),
    entry("coach-advice", { targetDate: today, bookId, minutes: 15, sessions: 1, progressTarget: 45,
      feedback: "短い学習を記録できています。", task: "読んだ内容を一文でまとめる", basis: "最近の合成学習記録", basedOn: sessionIds.slice(0, 2) }),
    entry("money-goal", { year: Number(today.slice(0, 4)), assetMust: 1000000, assetWant: 1500000,
      contributions: [{ label: "将来の積立", yen: 20000 }, { label: "年金の積立", yen: 8000 }] }),
    entry("money-assets", { checkedOn: today, source: "manual", total: 850000, cash: 250000, funds: 550000, pension: 50000 }),
    entry("money-budget", { ideal: 50000, limit: 80000 }),
    entry("money-cashflow", {
      bank: [{ label: "住居費", yen: 80000 }, { label: "合成の投資積立", yen: 12000 }],
      card: [{ label: "通信費", yen: 6000 }],
      income: { from: `${currentMonth}`, yen: 300000, commuteYen: 20000 }, overrides: [],
    }),
    entry("money-plan", { year: Number(today.slice(0, 4)), fromMonth: Number(today.slice(5, 7)), income: 320000,
      annual: [{ label: "季節の支出", yen: 120000 }, { label: "学びと趣味", yen: 60000 }],
      fixed: [{ label: "住居費", yen: 80000 }, { label: "通信費", yen: 6000 }],
      variable: [{ label: "食費", yen: 45000 }],
      saving: [{ label: "合成の投資積立", yen: 12000 }, { label: "現金積立", yen: 20000 }], reductions: [] }),
  ];
  for (const offset of [2, 1, 0]) {
    const month = monthBefore(currentMonth, offset);
    events.push(entry("money-month", {
      month, checkedOn: today, source: "manual",
      status: offset === 0 ? "provisional" : "confirmed",
      cards: [
        { card: "架空カードA", yen: 32000 + offset * 3000 },
        { card: "架空カードB", yen: 14500 + offset * 1500 },
      ],
    }));
  }
  return events;
}

export function initializeMockDatabase(file, now = Date.now()) {
  const db = new DatabaseSync(file);
  try {
    db.exec("CREATE TABLE IF NOT EXISTS events(owner TEXT,id TEXT,payload TEXT,PRIMARY KEY(owner,id))");
    db.exec("CREATE TABLE IF NOT EXISTS active_timers(owner TEXT PRIMARY KEY,payload TEXT NOT NULL)");
    const count = Number(db.prepare("SELECT COUNT(*) AS count FROM events").get().count);
    if (count !== 0) throw new Error("Refusing to seed a non-empty mock database; use npm run mock:reset for this mock database only.");
    const rows = mockEvents(now);
    const invalid = rows.find(row => !valid(row));
    if (invalid) throw new Error(`Invalid synthetic mock row: ${invalid.kind}`);
    const insert = db.prepare("INSERT INTO events(owner,id,payload) VALUES (?,?,?)");
    db.exec("BEGIN IMMEDIATE");
    try {
      for (const row of rows) insert.run("local", row.id, JSON.stringify(row));
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
    return rows.length;
  } finally {
    db.close();
  }
}
