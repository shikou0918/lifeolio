import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import test from "node:test";
import { chromium } from "playwright-core";
import { searchIndex, searchLibrary } from "../dist/learning/library.js";

const book = { kind: "book", id: "net", title: "実践ネットワーク", time: 1 };
const other = { kind: "book", id: "os", title: "OS の基礎", time: 2 };
const chapter = { kind: "chapter", id: "net-ch", parent: book.id, title: "名前解決", points: "古いポイント", time: 3 };
const latest = { ...chapter, kind: "revision", id: "net-rev", parent: chapter.id, points: "ＤＮＳ キャッシュと名前解決", time: 4 };
const progress = { ...chapter, id: "progress", title: "読書進捗（2026-12-28）", points: "進捗ログの語" };
const osChapter = { ...chapter, id: "os-ch", parent: other.id, title: "ファイル記述子", points: "ＦＤ とソケット" };
const lesson = {
  kind: "lesson", id: "dns", time: 8, chapter: chapter.id,
  theme: "DNS の教材", body: "導入。".repeat(80) + "リゾルバはキャッシュを確認する。" + "補足。".repeat(30),
  question: "解決の流れは？", note: "", book: book.title, unit: chapter.title, position: "",
  quiz: "役割を説明", answer: "名前解決", sample: false,
};
const socket = { ...lesson, id: "socket", chapter: osChapter.id, theme: "ソケットの教材", book: other.title, unit: osChapter.title, body: "ソケットは FD で参照する。" };
const fixtures = [book, other, chapter, latest, progress, osChapter, lesson, socket,
  { ...lesson, id: "dns-v1", time: 6, body: "古い教材の語" },
  { ...lesson, id: "dns-revision", time: 9, revisionOf: "dns", body: "リビジョン本文の語" },
  { ...lesson, id: "progress-lesson", chapter: progress.id, theme: "進捗添付の語" },
  { kind: "study", id: "log", parent: "dns", reply: "回答ログの語", time: 9 },
];

test("検索は現行の章・教材だけを本に結び付ける", () => {
  const index = searchIndex(fixtures);
  const search = (query, scope) => searchLibrary(index, query, scope);
  assert.deepEqual(search("  ｄｎｓ　キャッシュ  ", book.id).map((item) => item.href),
    ["#book/net/net-ch/points", "#lesson/dns"]);
  assert.equal(search("ソケット fd", other.id).length, 2);
  assert.equal(search("FD", book.id).length, 0);
  assert.equal(search("実践ネットワーク").find((item) => item.kind === "本").href, "#book/net");
  const [result] = search("リゾルバ");
  assert.equal(result.chapter, "名前解決");
  assert.match(result.snippet, /^….*リゾルバ.*…$/);
  for (const excluded of ["古いポイント", "古い教材の語", "進捗ログの語", "進捗添付の語", "回答ログの語", "リビジョン本文の語", "　  "])
    assert.equal(search(excluded).length, 0, excluded);
});

test("Chrome 1200px・390px で検索・絞り込み・章と教材への遷移", async (t) => {
  const server = spawn(process.execPath, ["dist/server.js"], {
    env: { PATH: process.env.PATH, PORT: "0", TEST_DB: ":memory:" },
  });
  t.after(() => server.kill());
  const [line] = await once(server.stdout, "data");
  const url = line.toString().trim().split(" ").at(-1);
  const browser = await chromium.launch({ channel: "chrome" });
  t.after(() => browser.close());

  for (const width of [1200, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 844 }, serviceWorkers: "block" });
    page.setDefaultTimeout(4500);
    await page.route("**/list", (route) => route.fulfill({ json: fixtures }));
    const writes = [];
    await page.route("**/save", (route) => {
      writes.push(route.request().url());
      return route.abort();
    });
    await page.goto(url);
    const searchButton = page.getByRole("button", { name: "検索", exact: true });
    const navButtons = page.locator("header nav button");
    await searchButton.waitFor();
    const styles = await navButtons.evaluateAll((buttons) => buttons.map((button) => {
      const style = getComputedStyle(button);
      const { width, height } = button.getBoundingClientRect();
      return { color: style.color, background: style.backgroundColor, border: style.borderStyle, width, height };
    }));
    assert.equal(styles.length, 4);
    for (const style of styles) {
      assert.equal(style.color, styles[0].color);
      assert.equal(style.background, "rgba(0, 0, 0, 0)");
      assert.equal(style.border, "none");
      assert.ok(style.width >= 44 && style.height >= 44);
    }
    await navButtons.first().focus();
    await page.keyboard.press("Tab");
    assert.ok(await searchButton.evaluate((button) => button.matches(":focus-visible")));
    await page.keyboard.press("Enter");
    const input = page.getByRole("searchbox");
    const scope = page.getByLabel("検索範囲");
    const status = page.locator("#search-status");
    await status.getByText("キーワードを入力してください。").waitFor();
    assert.equal(await scope.inputValue(), "");
    await input.fill("実践ネットワーク");
    await page.locator("#search-results a").filter({ has: page.locator("small", { hasText: /^本$/ }) }).click();
    await page.getByRole("heading", { name: book.title }).waitFor();
    await searchButton.click();
    assert.equal(await scope.inputValue(), book.id);
    await input.dispatchEvent("compositionstart");
    await input.fill("ソケット FD");
    assert.match(await status.textContent(), /キーワードを入力/);
    await input.dispatchEvent("compositionend");
    await status.getByText(/^0件/).waitFor();
    await scope.selectOption("");
    await status.getByText("2件", { exact: true }).waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.locator('#search-results a[href$="/points"]').click();
    await page.locator(".keypoints").getByText("ＦＤ とソケット").waitFor();
    await page.waitForFunction(() => document.activeElement?.id === "chapter-points");
    await page.goBack();
    assert.equal(await input.inputValue(), "ソケット FD");
    await page.locator('#search-results a[href="#lesson/socket"]').click();
    await page.locator("h1").getByText(socket.theme).waitFor();
    await page.locator(".prose").getByText(socket.body).waitFor();
    await page.reload();
    await page.locator(".prose").getByText(socket.body).waitFor();
    assert.deepEqual(writes, []);
    await page.close();
  }
});
