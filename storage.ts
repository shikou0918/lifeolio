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
  timerStatus(user: string): TimerSnapshot;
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
  // 旧版で保存済みの所有者が1人なら、その記録を引き継ぐ。複数人の記録は混ぜない。
  const owners = db.prepare("SELECT DISTINCT owner FROM events LIMIT 2").all();
  return {
    kind: "local",
    owner: owners.length === 1 ? String(owners[0].owner) : "local",
    timerStatus(user) {
      const row = get.get(user);
      const active: ActiveTimer | null = row ? JSON.parse(String(row.payload)) : null;
      return { active, now: Date.now() };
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
