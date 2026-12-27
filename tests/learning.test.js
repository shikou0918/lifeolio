import { isbn13 } from "../dist/covers.js";
import test from "node:test";
import assert from "node:assert/strict";
import {
  day,
  monday,
  summary,
  source,
  path,
  due,
  valid,
} from "../learning/model.js";
import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { request } from "node:http";
import { chromium } from "playwright-core";

test("L01 L03 L05 入力と図の境界", () => {
  const s = { question: "DNS?", book: "", unit: "％", position: "0", note: "" };
  assert.ok(source(s));
  assert.ok(!source({ ...s, position: "101" }));
  assert.ok(!source({ ...s, question: " " }));
  assert.deepEqual(path({ type: "dns" }, true), ["端末", "リゾルバ", "端末"]);
  assert.equal(path({ type: "dns" }, false).length, 9);
  assert.equal(path({ type: "script" }), null);
  assert.equal(path({ type: "steps", nodes: ["a", 5] }), null);
  assert.ok(
    !valid({
      id: crypto.randomUUID(),
      time: Date.now(),
      kind: "study",
      parent: "id",
      minutes: -1,
      result: null,
      reply: "",
    }),
  );
});
test("L04 L05 L08 JST 月曜境界、再挑戦、休養、0分", () => {
  const time = Date.parse("2026-12-20T15:00Z"),
    d = day(time);
  assert.equal(monday(d), d);
  assert.equal(day(time - 1), d - 1);
  const a = {
    kind: "study",
    parent: "x",
    time: time - 1,
    result: false,
    minutes: 9,
  };
  assert.equal(due([a], "x"), d);
  assert.equal(summary([a], time).status, "未記録");
  assert.equal(summary([{ kind: "rest", time }], time).status, "休養");
  const rows = [a, { ...a, time, result: true, minutes: 0 }];
  assert.deepEqual(summary(rows, time), {
    count: 1,
    minutes: 0,
    improved: 1,
    compared: 1,
    status: "記録済み",
  });
  assert.equal(due(rows, "x"), d + 2);
});
test("L07 PostgreSQL RLS 分離", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(
    `create role anon; create role authenticated; create schema auth; create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql as $$ select current_setting('test.uid')::uuid $$;grant usage on schema auth to authenticated;`,
  );
  await db.exec(
    await readFile("supabase/migrations/20261223_learning.sql", "utf8"),
  );
  const a = crypto.randomUUID(),
    b = crypto.randomUUID(),
    id = crypto.randomUUID();
  await db.exec(
    `insert into auth.users values ('${a}'),('${b}'); set role authenticated; set test.uid='${a}';insert into learning_events(id,payload) values ('${id}','{"id":"${id}"}');`,
  );
  assert.equal(
    (await db.query("select * from learning_events")).rows.length,
    1,
  );
  await db.exec(`set test.uid='${b}'`);
  assert.equal(
    (await db.query("select * from learning_events")).rows.length,
    0,
  );
  await assert.rejects(
    db.exec(
      `insert into learning_events values ('${a}','${b}','{"id":"${b}"}')`,
    ),
    /row-level security/,
  );
  for (const statement of [
    "delete from learning_events",
    "update learning_events set payload=payload",
  ])
    await assert.rejects(db.exec(statement), /permission denied/);
});
test("L01–08 Chrome: DNS 保存→再読込→回答→別端末→振り返り", async (t) => {
  const server = spawn(process.execPath, ["dist/server.js"], {
    env: { PATH: process.env.PATH, PORT: "0", TEST_DB: ":memory:" },
  });
  t.after(() => server.kill());
  const [line] = await once(server.stdout, "data");
  const url = line.toString().trim().split(" ").at(-1);
  const browser = await chromium.launch({ channel: "chrome" });
  t.after(() => browser.close());
  async function openHome(width) {
    const p = await browser.newPage({
      viewport: { width, height: 844 },
      serviceWorkers: "block",
    });
    p.setDefaultTimeout(3500);
    p.on("pageerror", (e) => console.log(e.message));
    await p.goto(url);
    await p.waitForSelector(".shelves");
    assert.equal(await p.locator("#login,[data-action=logout]").count(), 0);
    return p;
  }
  const p = await openHome(1200);
  await p.click("[data-action=ask]");
  await p.click("#ask button");
  await p.click("[data-action=hit]");
  assert.equal(await p.locator(".node").count(), 3);
  await p.click("[data-action=miss]");
  assert.equal(await p.locator(".node").count(), 9);
  await p.route(
    "**/save",
    async (route) => {
      await route.fetch();
      await route.abort();
    },
    { times: 1 },
  );
  await p.click("#save button.primary");
  await p.waitForSelector("#error:not(:empty)");
  await p.click("#save button.primary");
  await p.waitForSelector("#study");
  await p.reload();
  await p.waitForSelector("#cards button");
  assert.equal(await p.locator("#cards button").count(), 1);
  async function record(page, result) {
    await page.click("#cards button");
    await page.fill("[name=reply]", "<b>解答</b>");
    await page.selectOption("[name=result]", result);
    await page.fill("[name=minutes]", "5");
    await page.click("#study button");
    await page.getByText("学習を記録しました。").waitFor();
  }
  await record(p, "no");
  const mobile = await openHome(390);
  await record(mobile, "yes");
  await mobile.getByText(/前回 ・|前回 .*もう一度/).waitFor();
  assert.ok(
    await mobile.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await p.click("[data-action=home]");
  await p.click("[data-action=review]");
  await p.getByText("10 分", { exact: true }).waitFor();
  assert.deepEqual(await p.locator(".stats b").allTextContents(), [
    "2 回",
    "10 分",
    "1 回",
  ]);
  await p.route("**/list", async (route) => {
    const list = await (await route.fetch()).json();
    for (const row of list)
      if (row.kind === "lesson") row.diagram = { type: "bad" };
    await route.fulfill({ json: list });
  });
  await p.reload();
  await p.waitForSelector("#cards button");
  await p.click("#cards button");
  await p.getByText(/図を表示できません/).waitFor();
  assert.match(await p.locator(".prose").innerText(), /TTL/);
  await mobile.click("[data-action=home]");
  await mobile.click('[data-layout="spines"]');
  await mobile.reload();
  await mobile.waitForSelector(".shelves.spines");
  await mobile.click(".volume");
  await mobile.click("aside a:nth-of-type(2)");
  await mobile.getByText("この章のポイント").waitFor();
  await mobile.click("[data-action=home]");
  await mobile.click("[data-action=addBook]");
  await mobile.fill("[name=title]", "試用の本");
  const png = await mobile.locator("h1").screenshot();
  await mobile.setInputFiles("#coverFile", {
    name: "cover.png",
    mimeType: "image/png",
    buffer: png,
  });
  await mobile.click("#editor button.primary");
  await mobile.click("#addChapter");
  await mobile.fill("[name=title]", "通信の基礎");
  await mobile.fill("[name=points]", "要点1\n要点2");
  await mobile.click("#editor button.primary");
  await mobile.click("#editChapter");
  await mobile.fill("[name=points]", "修正した要点");
  await mobile.click("#editor button.primary");
  await mobile.getByText("修正した要点").waitFor();
  await mobile.reload();
  await mobile.getByText("修正した要点").waitFor();
  await mobile.click("#chapterAsk");
  await mobile.click("#ask button");
  await mobile.click("#save button.primary");
  await mobile.click("#backChapter");
  await mobile.waitForSelector("article [data-open]");
  await mobile.click("[data-action=home]");
  await mobile.click('[data-layout="covers"]');
  await mobile.reload();
  await mobile.waitForSelector(".real-cover");
  assert.ok(
    await mobile.locator(".real-cover").evaluate((img) => img.naturalWidth > 0),
  );
  await mobile.click(".volume");
  await mobile.getByText("修正した要点").waitFor();
  assert.ok(
    await mobile.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await mobile.getByText("書籍情報を編集", { exact: true }).click();
  const cover = await mobile.locator("h1").screenshot({ type: "jpeg" });
  const image = "data:image/jpeg;base64," + cover.toString("base64");
  await mobile.route("**/covers", (route) =>
    route.fulfill({ json: { items: [{ title: "試用の本", image }] } }),
  );
  await mobile.click("#lookup");
  await mobile.waitForSelector(".matches [aria-pressed=true]");
  await mobile.click("#coverEdit .primary");
  await mobile.waitForSelector(".real-cover");
  await mobile.click("[data-action=addBook]");
  await mobile.fill("#lookupQuery", "9784873117584");
  await mobile.click("#lookup");
  await mobile.waitForSelector(".matches [aria-pressed=true]");
  assert.equal(await mobile.inputValue("[name=title]"), "試用の本");
  await mobile.click("#editor .primary");
  await mobile.waitForSelector("#addChapter");
  await mobile.click("[data-action=home]");
  await mobile.waitForSelector(".real-cover");
  assert.equal(await mobile.locator(".real-cover").count(), 2);
  const other = await openHome(390);
  await other.route("**/config", (route) =>
    route.fulfill({ json: { signed: true, ai: true, cloud: true } }),
  );
  await other.route(
    "**/generate",
    (route) => route.fulfill({ status: 502, json: {} }),
    { times: 1 },
  );
  await other.reload();
  await other.click("[data-action=ask]");
  await other.fill("[name=question]", "テスト質問");
  await other.click("#ask button");
  await other.waitForSelector("#error:not(:empty)");
  assert.equal(await other.inputValue("[name=question]"), "テスト質問");
  await other.route("**/generate", (route) =>
    route.fulfill({
      json: {
        theme: "テスト教材",
        body: "本文",
        answer: "例",
        quiz: "設問",
        sample: false,
      },
    }),
  );
  await other.click("#ask button");
  await other.waitForSelector("#save");
});
test("Supabase は未ログイン時に学習記録へのアクセスを拒否", async (t) => {
  const server = spawn(process.execPath, ["dist/server.js"], {
    env: {
      PATH: process.env.PATH,
      PORT: "0",
      SUPABASE_URL: "https://example.invalid",
      SUPABASE_PUBLISHABLE_KEY: "stub",
    },
  });
  t.after(() => server.kill());
  const [line] = await once(server.stdout, "data");
  const url = line.toString().trim().split(" ").at(-1);
  assert.equal((await (await fetch(url + "/config")).json()).signed, false);
  for (const endpoint of ["/list", "/save"]) {
    assert.equal(
      (
        await fetch(url + endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        })
      ).status,
      401,
    );
  }
});

test("SQLite の API は直接接続と設定済みの Serve オリジンを許可する", async (t) => {
  const host = "mac.example.ts.net";
  const origin = "https://" + host;
  const server = spawn(process.execPath, ["dist/server.js"], {
    env: { PORT: "0", TEST_DB: ":memory:", TAILSCALE_SERVE_ORIGIN: origin },
  });
  t.after(() => server.kill());
  const [line] = await once(server.stdout, "data");
  const url = line.toString().trim().split(" ").at(-1);
  const send = (route, headers, body) =>
    new Promise((resolve, reject) => {
      const req = request(url + route, {
        method: body === undefined ? "GET" : "POST",
        headers: { "Content-Type": "application/json", ...headers },
      }, async (res) => {
        try {
          const chunks = [];
          for await (const chunk of res) chunks.push(chunk);
          resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString() });
        } catch (error) {
          reject(error);
        }
      });
      req.on("error", reject);
      req.end(JSON.stringify(body));
    });
  const book = {
    id: crypto.randomUUID(),
    kind: "book",
    title: "Serve のテスト",
    time: Date.now(),
  };
  assert.equal((await send("/", { host })).status, 200);
  assert.equal((await send("/config", { host, origin }, {})).status, 200);
  assert.equal((await send("/config", { host }, {})).status, 403);
  for (const headers of [
    { host },
    { host, origin: url },
    { host, origin: "" },
    { origin },
    { origin: url.replace("http:", "https:") },
    { host: "other.example.ts.net", origin: "https://other.example.ts.net" },
    { host: "other.example.ts.net", origin, "x-forwarded-host": host },
  ]) {
    assert.equal((await send("/save", headers, book)).status, 403);
  }
  assert.deepEqual(JSON.parse((await send("/list", {}, {})).body), []);
  assert.equal((await send("/save", { host, origin }, book)).status, 200);
  for (const localHost of [new URL(url).host, "localhost:" + new URL(url).port]) {
    const response = await send(
      "/list",
      { host: localHost, origin: "http://" + localHost },
      {},
    );
    assert.deepEqual(JSON.parse(response.body), [book]);
  }
});

test("ISBN-10・13とチェックディジット", () => {
  assert.equal(isbn13("ISBN-10: 0-306-40615-2"), "9780306406157");
  assert.equal(isbn13("９７８－４－８７３１１－７５８－４"), "9784873117584");
  assert.equal(isbn13("9784873117585"), false);
  assert.equal(isbn13("吾輩は猫である"), null);
});
