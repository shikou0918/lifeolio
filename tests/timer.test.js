import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { chromium } from "playwright-core";
import { day, summary, dashboard, sessionTotals } from "../learning/model.js";

test("タイマー集計：本別・自由学習・過去日・理解評価の分離", () => {
  const now = Date.parse("2026-12-22T00:00:00Z"), d = day(now);
  const entries = [
    {kind:"session", bookId:"x", seconds:90, studyDay:d, time:now},
    {kind:"session", bookId:"x", seconds:30, studyDay:d, time:now},
    {kind:"session", bookId:null, seconds:60, studyDay:d-1, time:now},
    {kind:"study", parent:"z", minutes:5, result:true, time:now},
  ];
  assert.deepEqual(sessionTotals(entries, "x", now), {today:120,total:120});
  assert.equal(summary(entries,now).count,4);
  assert.equal(summary(entries,now).minutes,8);
  assert.deepEqual(dashboard(entries,"week",now).slice(0,2).map(x=>[x.count,x.minutes,x.yes]),[[1,1,0],[3,7,1]]);
});

test("旧タイマーは操作できず、過去の実績と本別・自由学習の手入力を保持", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "lifeolio-study-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const filename = join(directory, "test.sqlite");
  const time = Date.now();
  const book = { kind: "book", id: crypto.randomUUID(), time, title: "テスト書籍" };
  const session = {
    kind: "session", id: crypto.randomUUID(), time, bookId: book.id,
    method: "timer", seconds: 180, studyDay: day(time),
  };
  const legacyTimer = {
    id: crypto.randomUUID(), bookId: book.id, bookTitle: book.title,
    elapsedMs: 30_000, startedAt: null, revision: 1,
  };
  const database = new DatabaseSync(filename);
  database.exec("CREATE TABLE events(owner TEXT,id TEXT,payload TEXT,PRIMARY KEY(owner,id)); CREATE TABLE active_timers(owner TEXT PRIMARY KEY,payload TEXT NOT NULL)");
  const insert = database.prepare("INSERT INTO events VALUES(?,?,?)");
  for (const entry of [book, session]) insert.run("local", entry.id, JSON.stringify(entry));
  database.prepare("INSERT INTO active_timers VALUES(?,?)").run("local", JSON.stringify(legacyTimer));
  database.close();
  const server = spawn(process.execPath, ["dist/server.js"], {
    env: { PATH: process.env.PATH, PORT: "0", TEST_DB: filename },
  });
  t.after(() => server.kill());
  const [line] = await once(server.stdout, "data");
  const url = line.toString().trim().split(" ").at(-1);
  const send = (data) => fetch(url + "/timer", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
  });
  for (const action of ["start", "pause", "resume", "finish", "discard"])
    assert.equal((await send({ action, id: legacyTimer.id, revision: 1, bookId: book.id })).status, 410);
  assert.deepEqual((await (await send({ action: "status" })).json()).active, legacyTimer);
  const browser = await chromium.launch({ channel: "chrome" });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
  const timerRequests = [];
  page.on("request", (request) => { if (request.url() === url + "/timer") timerRequests.push(request); });
  await page.goto(url + "/#book/" + book.id);
  await page.getByText("今日：3分 ｜ 累計：3分", { exact: true }).waitFor();
  assert.equal(await page.locator("[data-timer-action], #timer-bar, #mode, #chapterAsk").count(), 0);
  async function record(label, minutes) {
    await page.getByText(label, { exact: true }).click();
    await page.locator("#manual-study [name=manualMinutes]").fill(String(minutes));
    await page.locator("#manual-study button").click();
    await page.getByText("学習時間を記録しました。", { exact: true }).waitFor();
  }
  await record("時間を後から記録", 12);
  await page.getByText("今日：15分 ｜ 累計：15分", { exact: true }).waitFor();
  await page.getByRole("button", { name: "振り返り", exact: true }).click();
  await record("自由学習の時間を記録", 8);
  await page.locator(".dash-minutes .dash-total").getByText("23 分", { exact: true }).waitFor();
  await page.reload();
  await page.locator(".dash-count .dash-total").getByText("3 回", { exact: true }).waitFor();
  assert.equal(timerRequests.length, 0);
});
