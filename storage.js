import { DatabaseSync } from "node:sqlite";
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { mkdirSync } from "node:fs";
export function local(file) {
  mkdirSync("data", { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(
    "CREATE TABLE IF NOT EXISTS accounts(email TEXT PRIMARY KEY,salt TEXT,hash BLOB); CREATE TABLE IF NOT EXISTS events(owner TEXT,id TEXT,payload TEXT,PRIMARY KEY(owner,id))",
  );
  return {
    async login({ email, password, register }) {
      if (register) {
        const salt = randomBytes(16).toString("hex");
        if (
          !db
            .prepare("INSERT OR IGNORE INTO accounts VALUES(?,?,?)")
            .run(email, salt, scryptSync(password, salt, 64)).changes
        )
          return null;
      }
      const a = db.prepare("SELECT * FROM accounts WHERE email=?").get(email);
      return a && timingSafeEqual(a.hash, scryptSync(password, a.salt, 64))
        ? email
        : null;
    },
    async list(user) {
      return db
        .prepare("SELECT payload FROM events WHERE owner=?")
        .all(user)
        .map((r) => JSON.parse(r.payload));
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
export function cloud(url, key) {
  if (!url.startsWith("https://") || !key)
    throw Error("Supabase 設定を確認してください");
  const endpoint = "/rest/v1/learning_events";
  async function call(path, token, body) {
    const response = await fetch(url + path, {
      method: body ? "POST" : "GET",
      headers: {
        apikey: key,
        ...(token ? { Authorization: "Bearer " + token } : {}),
        "Content-Type": "application/json",
        Prefer: "resolution=ignore-duplicates",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw Error("Supabase");
    return response;
  }
  return {
    async login({ email, password, register }) {
      if (register) return null;
      const r = await call("/auth/v1/token?grant_type=password", null, {
        email,
        password,
      });
      return (await r.json()).access_token;
    },
    async list(token) {
      const rows = [];
      for (;;) {
        const batch = await (
          await call(
            endpoint +
              "?select=payload&order=id&limit=100&offset=" +
              rows.length,
            token,
          )
        ).json();
        if (!batch.length) return rows;
        rows.push(...batch.map((x) => x.payload));
      }
    },
    async add(token, e) {
      await call(endpoint, token, { id: e.id, payload: e });
    },
  };
}
