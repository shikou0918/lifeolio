import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import type { ActiveTimer, TimerSnapshot, Entry } from "./learning/types.js";

interface Store {
  list(user: string): Promise<Entry[]>;
  add(user: string, entry: Entry): Promise<void>;
}

interface LocalStore extends Store {
  kind: "local";
  owner: string;
  timer(user: string, input: Record<string, unknown>): TimerSnapshot | null;
}

interface CloudStore extends Store {
  kind: "cloud";
  login(input: {
    email: string;
    password: string;
    register?: unknown;
  }): Promise<string | null>;
}

export function local(file: string): LocalStore {
  mkdirSync("data", { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(
    "CREATE TABLE IF NOT EXISTS events(owner TEXT,id TEXT,payload TEXT,PRIMARY KEY(owner,id))",
  );
  db.exec("CREATE TABLE IF NOT EXISTS active_timers(owner TEXT PRIMARY KEY,payload TEXT NOT NULL)");
  const get = db.prepare("SELECT payload FROM active_timers WHERE owner=?");
  const set = db.prepare("INSERT INTO active_timers VALUES (?,?) ON CONFLICT(owner) DO UPDATE SET payload=excluded.payload");
  const clear = db.prepare("DELETE FROM active_timers WHERE owner=?");
  const entries = db.prepare("SELECT payload FROM events WHERE owner=?");
  const add = db.prepare("INSERT INTO events VALUES(?,?,?)");
  // 旧版で保存済みの所有者が1人なら、その記録を引き継ぐ。複数人の記録は混ぜない。
  const owners = db.prepare("SELECT DISTINCT owner FROM events LIMIT 2").all();
  return {
    kind: "local",
    owner: owners.length === 1 ? String(owners[0].owner) : "local",
    timer(user, input) {
      const now = Date.now();
      const row = get.get(user);
      let active: ActiveTimer | null = row ? JSON.parse(String(row.payload)) : null;
      if (input.action === "status") return { active, now };
      if (input.action === "start") {
        if (active) return null;
        const bookId = input.bookId;
        const book = bookId === null ? null : entries.all(user).map(r => JSON.parse(String(r.payload)) as Entry)
          .find(x => x.kind === "book" && x.id === bookId);
        if (bookId !== null && (!book || book.kind !== "book")) return null;
        active = { id: crypto.randomUUID(), bookId: bookId as string | null,
          bookTitle: book?.kind === "book" ? book.title : "自由学習", elapsedMs: 0, startedAt: now, revision: 0 };
        set.run(user, JSON.stringify(active));
        return { active, now };
      }
      if (!active || input.id !== active.id || input.revision !== active.revision) return null;
      if (input.action === "pause" && active.startedAt !== null) {
        active.elapsedMs += Math.max(0, now - active.startedAt);
        active.startedAt = null;
      } else if (input.action === "resume" && active.startedAt === null) {
        active.startedAt = now;
      } else if (input.action === "discard") {
        clear.run(user);
        return { active: null, now };
      } else if (input.action === "finish") {
        const elapsed = active.elapsedMs + (active.startedAt === null ? 0 : Math.max(0, now - active.startedAt));
        // Forgotten timers must be corrected manually instead of silently capping time.
        if (elapsed > 86400000 || (elapsed >= 7200000 && input.confirmLong !== true)) return null;
        const entry: Entry = { id: active.id, time: now, kind: "session", bookId: active.bookId,
          method: "timer", seconds: Math.floor(elapsed / 1000), studyDay: Math.floor((now + 9 * 3600000) / 86400000) };
        db.exec("BEGIN IMMEDIATE");
        try {
          add.run(user, entry.id, JSON.stringify(entry));
          clear.run(user);
          db.exec("COMMIT");
        } catch (error) { db.exec("ROLLBACK"); throw error; }
        return { active: null, now, finished: true };
      } else return null;
      active.revision++;
      set.run(user, JSON.stringify(active));
      return { active, now };
    },
    async list(user) {
      return db
        .prepare("SELECT payload FROM events WHERE owner=?")
        .all(user)
        .map((r) => JSON.parse(String(r.payload)));
    },
    async add(user, e) {
      db.prepare("INSERT OR IGNORE INTO events VALUES(?,?,?)").run(
        user,
        e.id,
        JSON.stringify(e),
      );
    },
  };
}
export function cloud(
  url: string | undefined,
  key: string | undefined,
): CloudStore {
  const base = new URL(url ?? "");
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(base.hostname);
  if (
    !key ||
    base.username ||
    base.password ||
    base.pathname !== "/" ||
    base.search ||
    base.hash ||
    !(base.protocol === "https:" || (loopback && base.protocol === "http:"))
  )
    throw Error("Supabase 設定を確認してください");
  const apiKey = key;
  const endpoint = "/rest/v1/learning_events";
  async function call(path: string, token: string | null, body?: object) {
    const response = await fetch(base.origin + path, {
      method: body ? "POST" : "GET",
      headers: {
        apikey: apiKey,
        ...(token ? { Authorization: "Bearer " + token } : {}),
        "Content-Type": "application/json",
        Prefer: "resolution=ignore-duplicates",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
    if (
      path.startsWith("/auth/v1/token?") &&
      [400, 401].includes(response.status)
    )
      return null;
    if (!response.ok) throw Error("Supabase");
    return response;
  }
  return {
    kind: "cloud",
    async login({ email, password, register }) {
      if (register) return null;
      const r = await call("/auth/v1/token?grant_type=password", null, {
        email,
        password,
      });
      return r ? (await r.json()).access_token : null;
    },
    async list(token) {
      const rows: Entry[] = [];
      for (;;) {
        const response = await call(
          endpoint + "?select=payload&order=id&limit=100&offset=" + rows.length,
          token,
        );
        if (!response) throw Error("Supabase");
        const batch: { payload: Entry }[] = await response.json();
        if (!batch.length) return rows;
        rows.push(...batch.map((x) => x.payload));
      }
    },
    async add(token, e) {
      await call(endpoint, token, { id: e.id, payload: e });
    },
  };
}
