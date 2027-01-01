import test from "node:test";
import assert from "node:assert/strict";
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

test("本別タイマーを別ブラウザで引継ぎ・一時停止・再開・終了、手入力", async t => {
  const server = spawn(process.execPath, ["dist/server.js"], {env:{PATH:process.env.PATH,PORT:"0",TEST_DB:":memory:"}});
  t.after(()=>server.kill());
  const [line] = await once(server.stdout,"data");
  const url = line.toString().trim().split(" ").at(-1);
  const browser = await chromium.launch({channel:"chrome"});
  t.after(()=>browser.close());
  const p = await browser.newPage({viewport:{width:1200,height:900},serviceWorkers:"block"});
  const phone = await browser.newPage({viewport:{width:390,height:844},serviceWorkers:"block"});
  const book = {kind:"book",id:crypto.randomUUID(),time:Date.now(),title:"テスト書籍"};
  assert.equal((await p.request.post(url+"/save",{data:book})).status(),200);
  await p.goto(url+"/#book/"+book.id);
  await p.locator("[data-book-timer] [data-timer-action=start]").click();
  await p.getByText("計測中・別画面でも継続").waitFor();
  const read = async () => (await (await p.request.post(url+"/timer",{data:{action:"status"}})).json()).active;
  const running = await read();
  assert.equal(running.bookId,book.id);
  await phone.goto(url+"/#book/"+book.id);
  await phone.locator("#timer-bar [data-timer-action=pause]").click();
  await phone.getByText("一時停止中").waitFor();
  const paused = await read();
  assert.equal(paused.startedAt,null);
  assert.ok(paused.elapsedMs>=0);
  const stale = await p.request.post(url+"/timer",{data:{action:"finish",id:running.id,revision:running.revision}});
  assert.equal(stale.status(),409);
  await phone.reload();
  await phone.locator("[data-timer-action=resume]").click();
  await phone.getByText("計測中・別画面でも継続").waitFor();
  await phone.waitForTimeout(1050);
  await phone.locator("[data-timer-action=finish]").click();
  await phone.getByText("学習時間を記録しました。").waitFor();
  assert.equal(await read(),null);
  const retry = await p.request.post(url+"/timer",{data:{action:"finish",id:paused.id,revision:paused.revision+1}});
  assert.equal(retry.status(),409);
  let rows = await (await p.request.post(url+"/list",{data:{}})).json();
  assert.equal(rows.filter(x=>x.kind==="session").length,1);
  assert.equal(rows.find(x=>x.kind==="session").bookId,book.id);
  assert.equal(rows.find(x=>x.kind==="session").method,"timer");
  assert.ok(rows.find(x=>x.kind==="session").seconds>=1);
  await p.reload();
  await p.locator(".manual-study summary").click();
  await p.locator("#manual-study [name=manualMinutes]").fill("12");
  await p.locator("#manual-study button[type=submit]").click();
  await p.getByText("学習時間を記録しました。").waitFor();
  await p.click("[data-action=review]");
  await p.locator(".stats b").first().getByText("2 回",{exact:true}).waitFor();
  rows = await (await p.request.post(url+"/list",{data:{}})).json();
  assert.equal(rows.filter(x=>x.kind==="session").length,2);
  assert.equal(rows.filter(x=>x.kind==="session" && x.method==="manual").length,1);
  assert.ok(await phone.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
});


test("長時間の計測は確認を求め、24時間超の記録を拒否", async () => {
  const { local } = await import("../dist/storage.js");
  const store = local(":memory:");
  const original = Date.now;
  let now = original();
  Date.now = () => now;
  try {
    const started = store.timer(store.owner, { action: "start", bookId: null }).active;
    const finish = { action: "finish", id: started.id, revision: started.revision };
    now += 2 * 3600000;
    assert.equal(store.timer(store.owner, finish), null);
    now += 23 * 3600000;
    assert.equal(store.timer(store.owner, { ...finish, confirmLong: true }), null);
    assert.equal((await store.list(store.owner)).length, 0);
    assert.equal(store.timer(store.owner, { action: "status" }).active.id, started.id);
  } finally { Date.now = original; }
});
