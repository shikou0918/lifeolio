import type { Config, Entry, EntryInput, LessonContent, TimerSnapshot } from "./types.js";

interface Responses {
  config: Config;
  timer: TimerSnapshot;
  list: Entry[];
  save: Entry[];
  login: object;
  logout: object;
  generate: LessonContent;
  covers: {
    invalid?: boolean;
    items: { image: string; title?: string; isbn?: string; author?: string }[];
  };
}

export async function api<Route extends keyof Responses>(
  route: Route,
  data: object = {},
): Promise<Responses[Route]> {
  const r = await fetch("/" + route, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  }).catch(() => {
    throw Error(
      "通信が途切れました。入力を残しています。再接続後に同じ操作をお試しください。",
    );
  });
  if (!r.ok)
    throw Error(
      r.status === 409 ? "別の端末でタイマーの状態が変わりました。最新の状態を確認してください。" : r.status === 401
        ? "ログインを確認してください。期限切れの場合は再読み込みしてください。"
        : "通信または処理に失敗しました。接続と入力を確認して再試行してください。",
    );
  return r.json();
}
const pendingSaves = new WeakMap<
  HTMLElement,
  { body: string; id: string; time: number }
>();

export async function saveEntry<T extends EntryInput>(
  control: HTMLElement,
  data: T,
) {
  const body = JSON.stringify(data);
  let pending = pendingSaves.get(control);
  if (!pending || pending.body !== body) {
    pending = { body, id: crypto.randomUUID(), time: Date.now() };
    pendingSaves.set(control, pending);
  }
  const entry = { ...data, id: pending.id, time: pending.time };
  const rows = await api("save", entry);
  pendingSaves.delete(control);
  return { entry, rows };
}
