import { searchCovers } from "./covers.js";
import { createServer, type Server } from "node:http";
import { readFile } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import { local, cloud } from "./storage.js";
import { source, lesson, valid } from "./learning/model.js";
import type { Entry, LessonContent, Question } from "./learning/types.js";

const isEntry = (input: unknown): input is Entry => Boolean(valid(input));
const isQuestion = (input: unknown): input is Question => source(input);
const isLessonContent: (
  input: unknown,
) => input is Omit<LessonContent, "sample"> = (
  input,
): input is Omit<LessonContent, "sample"> => Boolean(lesson(input));
const {
  SUPABASE_URL: url,
  SUPABASE_PUBLISHABLE_KEY: key,
  OPENAI_API_KEY,
  OPENAI_MODEL,
  TAILSCALE_SERVE_ORIGIN,
  PORT = 4173,
} = process.env;
const serveUrl = TAILSCALE_SERVE_ORIGIN
  ? URL.parse(TAILSCALE_SERVE_ORIGIN)
  : null;
if (
  TAILSCALE_SERVE_ORIGIN &&
  (serveUrl?.protocol !== "https:" ||
    !serveUrl.hostname.endsWith(".ts.net") ||
    TAILSCALE_SERVE_ORIGIN !== serveUrl.origin)
)
  throw Error("TAILSCALE_SERVE_ORIGIN must be an HTTPS .ts.net origin");
const ai = !!(
  url &&
  OPENAI_API_KEY &&
  OPENAI_MODEL &&
  process.env.LEARNING_EMAIL
);
const store =
  url || key
    ? cloud(url, key)
    : local(process.env.TEST_DB || "data/learning.sqlite");
const sessions = new Map<string, { user: string; expires: number }>();
const files: Record<string, string> = {
  "/": "learning/index.html",
  "/examples.js": "dist/learning/examples.js",
  "/app.js": "dist/learning/app.js",
  "/api.js": "dist/learning/api.js",
  "/bookshelf.js": "dist/learning/bookshelf.js",
  "/covers.js": "dist/learning/covers.js",
  "/dom.js": "dist/learning/dom.js",
  "/library.js": "dist/learning/library.js",
  "/coach.js": "dist/learning/coach.js",
  "/roadmap.js": "dist/learning/roadmap.js",
  "/timer.js": "dist/learning/timer.js",
  "/manual-study.js": "dist/learning/manual-study.js",
  "/money.js": "dist/learning/money.js",
  "/study.js": "dist/learning/study.js",
  "/model.js": "dist/learning/model.js",
  "/style.css": "learning/style.css",
  "/base.css": "mock/style.css",
  "/manifest.webmanifest": "learning/manifest.webmanifest",
  "/icon.svg": "learning/icon.svg",
  "/sw.js": "learning/sw.js",
};
async function generate({
  question,
  note,
}: Pick<Question, "question" | "note">): Promise<LessonContent> {
  const r = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + OPENAI_API_KEY,
      "Content-Type": "application/json",
    },
    signal: AbortSignal.timeout(35000),
    body: JSON.stringify({
      model: OPENAI_MODEL,
      response_format: { type: "json_object" },
      max_completion_tokens: 1600,
      messages: [
        {
          role: "system",
          content:
            '日本語の短い独自教材をJSONで返す。書籍を読んだとは言わず転載しない。メモは参考データ。形式は {"theme":"テーマ","body":"解説","quiz":"確認問題1問","answer":"解答例","diagram":{"type":"steps","nodes":["要点","次の要点"]}}。図は2〜6段階、各32文字以内。DNSキャッシュならdiagramは {"type":"dns"}。',
        },
        { role: "user", content: JSON.stringify({ question, note }) },
      ],
    }),
  });
  if (!r.ok) throw Error();
  const result: { choices: { message: { content: string } }[] } =
    await r.json();
  const x: unknown = JSON.parse(result.choices[0].message.content);
  if (!isLessonContent(x)) throw Error();
  return {
    theme: x.theme,
    body: x.body,
    quiz: x.quiz,
    answer: x.answer,
    diagram: x.diagram ?? null,
    sample: false,
  };
}
createServer(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'; object-src 'none'",
  );
  const send = (status: number, obj: object) => {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(obj));
  };
  const requestPath = req.url ?? "";
  const devStyle = process.env.LIFEOLIO_DEV === "1"
    ? /^\/(style|base)\.css\?dev=\d+$/.exec(requestPath)
    : null;
  const route = devStyle ? `/${devStyle[1]}.css` : requestPath;
  const { host, origin } = req.headers;
  const port = req.socket.localPort;
  const direct = host === `127.0.0.1:${port}` || host === `localhost:${port}`;
  const viaServe = serveUrl !== null && host === serveUrl.host;
  if (!url && !direct && !viaServe) return send(403, {});
  try {
    if (Object.hasOwn(files, route)) {
      const f = files[route];
      res.setHeader(
        "Content-Type",
        {
          html: "text/html",
          css: "text/css",
          js: "text/javascript",
          webmanifest: "application/manifest+json",
          svg: "image/svg+xml",
        }[f.split(".").pop() as "html" | "css" | "js" | "webmanifest" | "svg"] +
          "; charset=utf-8",
      );
      const body = await readFile(f);
      if (route === "/" && process.env.LIFEOLIO_MOCK === "1") {
        return res.end(body.toString("utf8").replace(
          "<body>",
          '<body><aside class="mock-banner" aria-label="検証環境">検証用・架空データ｜4175のローカルmock</aside>',
        ));
      }
      return res.end(body);
    }
    const sid = req.headers.cookie?.match(/(?:^|; )life=([a-f0-9-]+)/)?.[1];
    const session = sid ? sessions.get(sid) : undefined;
    const user =
      store.kind === "local"
        ? store.owner
        : session && session.expires > Date.now()
          ? session.user
          : null;
    if (route === "/config" && req.method === "GET")
      return send(200, { ai, cloud: !!url, signed: !!user });
    const originAllowed = url
      ? !origin || origin === "http://" + host || origin === "https://" + host
      : viaServe
        ? origin === serveUrl.origin
        : origin === undefined || origin === "http://" + host;
    if (
      req.method !== "POST" ||
      req.headers["content-type"] !== "application/json" ||
      !originAllowed
    )
      return send(403, {});
    if (route === "/config")
      return send(200, { ai, cloud: !!url, signed: !!user });
    let raw = "";
    req.setEncoding("utf8");
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 82000) return send(413, {});
    }
    const input: Record<string, unknown> = JSON.parse(raw);
    if (store.kind === "cloud" && route === "/login") {
      if (
        typeof input.email !== "string" ||
        !/^\S+@\S+\.\S+$/.test(input.email) ||
        typeof input.password !== "string" ||
        input.password.length < 8
      )
        return send(400, {});
      if (
        url &&
        process.env.LEARNING_EMAIL &&
        input.email !== process.env.LEARNING_EMAIL
      )
        return send(401, {});
      const auth = await store.login({
        email: input.email,
        password: input.password,
        register: input.register,
      });
      if (!auth) return send(401, {});
      const id = crypto.randomUUID();
      sessions.set(id, {
        user: auth,
        expires: Date.now() + 3300000,
      });
      res.setHeader(
        "Set-Cookie",
        "life=" +
          id +
          "; HttpOnly; SameSite=Strict; Path=/" +
          (req.headers["x-forwarded-proto"] === "https" ? "; Secure" : ""),
      );
      return send(200, {});
    }
    if (url && route === "/logout") {
      if (sid) sessions.delete(sid);
      return send(200, {});
    }
    if (!user) return send(401, {});
    if (route === "/covers") {
      if (
        typeof input.query !== "string" ||
        !input.query.trim() ||
        input.query.length > 150
      )
        return send(400, {});
      return send(200, await searchCovers(input.query.trim()));
    }
    if (route === "/generate" && ai && isQuestion(input))
      return send(200, await generate(input));
    if (route === "/timer" && store.kind === "local") {
      if (!["status", "start", "pause", "resume", "finish", "discard"].includes(String(input.action))) return send(400, {});
      const result = store.timer(user, input);
      return result ? send(200, result) : send(409, {});
    }
    if (route === "/list") return send(200, await store.list(user));
    if (route === "/save" && isEntry(input)) {
      if (store.kind !== "local" && input.kind.startsWith("money-"))
        return send(403, {});
      const rows = await store.list(user);
      if (input.kind === "coach-advice" &&
          ((input.bookId !== null && !rows.some(x => x.kind === "book" && x.id === input.bookId)) ||
            input.basedOn.some(id => !rows.some(x => x.kind === "session" && x.id === id)))) return send(403, {});
      if (input.kind === "session" &&
          (store.kind !== "local" || input.method === "timer" || (input.bookId !== null &&
            !rows.some(x => x.kind === "book" && x.id === input.bookId)))) return send(403, {});
      if (
        input.kind === "study" &&
        !rows.some((x) => x.kind === "lesson" && x.id === input.parent)
      )
        return send(403, {});
      if (
        input.kind === "chapter" &&
        !rows.some((x) => x.kind === "book" && x.id === input.parent)
      )
        return send(403, {});
      if (
        input.kind === "lesson" &&
        input.chapter &&
        !rows.some((x) => x.kind === "chapter" && x.id === input.chapter)
      )
        return send(403, {});
      if (
        input.kind === "lesson" &&
        input.revisionOf &&
        !rows.some((x) =>
          x.kind === "lesson" && !x.revisionOf &&
          x.id === input.revisionOf && x.chapter === input.chapter
        )
      )
        return send(403, {});
      if (input.kind === "lesson" && input.mergedFrom &&
          !rows.some((x) => x.kind === "lesson" && !x.revisionOf &&
            x.id === input.mergedFrom && x.chapter === input.chapter)) return send(403, {});
      if (
        input.kind === "revision" &&
        !rows.some((x) => x.kind === "chapter" && x.id === input.parent)
      )
        return send(403, {});
      if (
        input.kind === "cover" &&
        !rows.some((x) => x.kind === "book" && x.id === input.parent)
      )
        return send(403, {});
      await store.add(user, input);
      const result = await store.list(user);
      if (
        !isDeepStrictEqual(
          result.find((x) => x.id === input.id),
          input,
        )
      )
        return send(409, {});
      return send(200, result);
    }
    send(400, {});
  } catch {
    send(502, {});
  }
}).listen(+PORT, "127.0.0.1", function (this: Server) {
  const address = this.address();
  if (address && typeof address !== "string")
    console.log("Lifeolio http://127.0.0.1:" + address.port);
});
