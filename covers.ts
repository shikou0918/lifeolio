// Searches are explicit. Only fixed Open Library endpoints receive the query.
async function request(url: string) {
  const r = await fetch(url, {
    signal: AbortSignal.timeout(8500),
    headers: {
      "User-Agent": "Lifeolio/0.1 (https://github.com/shikou0918/lifeolio)",
    },
  });
  if (r.status === 404) return null;
  if (!r.ok) throw Error("Book lookup unavailable");
  return r;
}
export function isbn13(text: string) {
  const code = text
    .normalize("NFKC")
    .replace(/^ISBN(?:-1[03])?\s*:?/i, "")
    .replace(/[\s‐‑–ー-]/g, "")
    .toUpperCase();
  if (!/^(?:\d{9}[\dX]|\d{13})$/.test(code)) return null;
  let prefix = code.slice(0, -1);
  if (code.length === 10) {
    const sum = [...code].reduce(
      (n, c, i) => n + (c === "X" ? 10 : Number(c)) * (10 - i),
      0,
    );
    if (sum % 11) return false;
    prefix = "978" + prefix;
  }
  const check =
    (10 -
      ([...prefix].reduce((n, c, i) => n + Number(c) * (i % 2 ? 3 : 1), 0) %
        10)) %
    10;
  const result = prefix + check;
  return /^97[89]/.test(result) && (code.length === 10 || code === result)
    ? result
    : false;
}
async function loadCover(id: string) {
  const response = await request(
    "https://covers.openlibrary.org/b/" + id + "-M.jpg?default=false",
  );
  if (
    !response ||
    !response.headers.get("content-type")?.startsWith("image/jpeg")
  )
    return null;
  const bytes = Buffer.from(await response.arrayBuffer());
  if (
    bytes.length < 300 ||
    bytes.length > 600000 ||
    bytes.readUInt16BE() !== 0xffd8
  )
    return null;
  return "data:image/jpeg;base64," + bytes.toString("base64");
}
interface Edition {
  cover_i?: number;
  title?: string;
  author_name?: string[];
}

export async function searchCovers(query: string) {
  const isbn = isbn13(query);
  if (isbn === false) return { invalid: true };
  const params = new URLSearchParams(
    isbn ? { isbn, limit: "1" } : { title: query, limit: "6" },
  );
  const response = await request(
    "https://openlibrary.org/search.json?" + params,
  );
  const docs: Edition[] = response ? (await response.json()).docs : [];
  const candidates = isbn
    ? [docs[0] || {}]
    : docs
        .filter(
          (x) =>
            typeof x.cover_i === "number" &&
            Number.isSafeInteger(x.cover_i) &&
            x.cover_i > 0,
        )
        .slice(0, 4);
  const results = await Promise.allSettled(
    candidates.map(async (doc) => {
      const image = await loadCover(
        isbn ? "isbn/" + isbn : "id/" + doc.cover_i,
      );
      if (!image) return null;
      return {
        image,
        title: String(doc.title || "").slice(0, 150),
        author: String(doc.author_name?.[0] || "").slice(0, 90),
        isbn,
      };
    }),
  );
  if (results.length && results.every((x) => x.status === "rejected"))
    throw Error("Cover download failed");
  return {
    items: results.flatMap((x) =>
      x.status === "fulfilled" && x.value ? [x.value] : [],
    ),
  };
}
