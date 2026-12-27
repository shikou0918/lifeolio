import { api } from "./api.js";
import { element } from "./dom.js";
import { coverOK } from "./model.js";

export const coverPicker =
  '<div class="lookup"><label>表紙を探す<input id="lookupQuery" maxlength="150" placeholder="書名または ISBN"></label><button type="button" id="lookup">表紙を検索</button><small>検索時に書名または ISBN を Open Library に送信します。</small><div id="choices" role="status"></div></div><label>表紙画像（任意）<input type="file" id="coverFile" accept="image/jpeg,image/png,image/webp"></label><small>JPEG・PNG・WebP、10 MB まで。縮小した画像を本と同じ保存先に記録します。</small>';
export function bindLookup(title = "") {
  const query = element<HTMLInputElement>("#lookupQuery"),
    file = element<HTMLInputElement>("#coverFile"),
    choices = element("#choices"),
    button = element<HTMLButtonElement>("#lookup"),
    name = document.querySelector<HTMLInputElement>("#editor [name=title]");
  query.value = title;
  if (name) query.placeholder = "空欄の場合は上の書名で検索";
  let version = 0;
  const clear = () => {
    version++;
    choices.replaceChildren();
    delete file.dataset.selected;
  };
  query.oninput = clear;
  file.onchange = clear;
  query.onkeydown = (e) => {
    if (e.key === "Enter" && !e.isComposing) {
      e.preventDefault();
      button.click();
    }
  };
  button.onclick = async () => {
    const text = query.value.trim() || name?.value.trim() || "";
    clear();
    if (!text) {
      choices.textContent = "書名または ISBN を入力してください。";
      return;
    }
    const request = version;
    button.disabled = true;
    choices.textContent = "表紙を検索しています…";
    try {
      const { items, invalid } = await api("covers", { query: text });
      if (request !== version) return;
      if (invalid) {
        choices.textContent = "ISBN の数字を確認してください。";
        return;
      }
      if (!items.length) {
        choices.textContent =
          "表紙が見つかりません。別の書名や ISBN、画像ファイルをお試しください。";
        return;
      }
      choices.innerHTML =
        '<p>使う表紙を選択してください。</p><div class="matches"></div>';
      const grid = element(".matches");
      for (const item of items) {
        const option = document.createElement("button");
        option.type = "button";
        option.setAttribute("aria-pressed", "false");
        const img = document.createElement("img");
        img.src = item.image;
        img.alt = "";
        option.append(
          img,
          document.createTextNode(
            [item.title || item.isbn, item.author].filter(Boolean).join(" ／ "),
          ),
        );
        option.onclick = () => {
          file.value = "";
          file.dataset.selected = item.image;
          for (const el of grid.children)
            el.setAttribute("aria-pressed", String(el === option));
          if (
            name &&
            item.title &&
            (!name.value.trim() || (name.value.trim() === text && item.isbn))
          )
            name.value = item.title;
          element("#choices p").textContent =
            "表紙を選択しました。書名を確認して保存してください。";
        };
        grid.append(option);
      }
      if (items.length === 1) grid.querySelector("button")?.click();
    } catch {
      choices.textContent =
        "表紙を取得できませんでした。時間をおいて再検索するか画像を選んでください。";
    } finally {
      button.disabled = false;
    }
  };
}
export async function readCover() {
  if (element<HTMLButtonElement>("#lookup")?.disabled)
    throw Error("表紙の検索が終わるまでお待ちください。");
  const input = element<HTMLInputElement>("#coverFile");
  const file = input?.dataset.selected
    ? new Blob(
        [
          Uint8Array.from(atob(input.dataset.selected.split(",")[1]), (c) =>
            c.charCodeAt(0),
          ),
        ],
        { type: "image/jpeg" },
      )
    : input.files?.[0];
  if (!file) return;
  if (
    !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
    file.size > 10 * 1024 * 1024
  )
    throw Error("10 MB 以下の JPEG・PNG・WebP を選んでください。");
  const bitmap = await createImageBitmap(file).catch(() => {
    throw Error("画像を開けません。別の画像を選んでください。");
  });
  try {
    const canvas = document.createElement("canvas");
    for (const size of [720, 540, 400, 300, 200]) {
      const ratio = Math.min(1, size / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
      canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
      const ctx = canvas.getContext("2d");
      if (!ctx) break;
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL("image/jpeg", 0.86);
      if (coverOK(data)) return data;
    }
    throw Error("画像を縮小できませんでした。");
  } finally {
    bitmap.close();
  }
}
