import type { Book, Chapter, Entry, Lesson } from "./types.js";
import { flow } from "./model.js";

// A diagram revision is appended as a lesson event. Keep the original identity
// and study history while applying the latest valid diagram and its references.
export function savedLessons(rows: Entry[]): Lesson[] {
  const lessons = rows.filter((row) => row.kind === "lesson");
  const revisions = lessons
    .filter((row) => row.revisionOf && flow(row.diagram))
    .sort((a, b) => b.time - a.time || a.id.localeCompare(b.id));
  const originals = lessons.filter((row) => !row.revisionOf);
  const current = new Map(originals.map((row) => [
    row.id, revisions.find((r) => r.revisionOf === row.id && r.chapter === row.chapter),
  ]));
  const merged = new Map<string, string>();
  const involved = new Set<string>();
  for (const revision of revisions) {
    const { revisionOf, mergedFrom, chapter } = revision;
    if (!revisionOf || !mergedFrom || !chapter || current.get(revisionOf) !== revision ||
        involved.has(revisionOf) || involved.has(mergedFrom) || revisionOf === mergedFrom ||
        !originals.some((row) => row.id === mergedFrom && row.chapter === chapter)) continue;
    merged.set(revisionOf, mergedFrom);
    involved.add(revisionOf);
    involved.add(mergedFrom);
  }
  const hidden = new Set(merged.values());
  return originals
    .filter((row) => !hidden.has(row.id))
    .map((row) => {
      const revision = current.get(row.id);
      const previousId = merged.get(row.id);
      const renamed = revisions.find((r) => r.rename === true &&
        r.revisionOf === row.id && r.chapter === row.chapter);
      const title = renamed ? { theme: renamed.theme } : {};

      if (revision && previousId) {
        const { theme, question, body, quiz, answer, note, diagram } = revision;
        return { ...row, theme, question, body, quiz, answer, note, diagram, ...title, previousIds: [previousId] };
      }
      return revision
        ? { ...row, ...title, diagram: revision.diagram, ...(revision.note === undefined ? {} : { note: revision.note }) }
        : row;
    })
    .sort((a, b) => b.time - a.time);
}

export function library(rows: Entry[]): Book[] {
  const ordered = rows.slice().sort((a, b) => a.time - b.time);
  const lessons = savedLessons(rows);
  const books: Book[] = ordered
    .filter((x) => x.kind === "book")
    .map((b) => ({
      ...b,
      title: ordered.findLast(
        (x): x is Extract<Entry, { kind: "book-title" }> =>
          x.kind === "book-title" && x.parent === b.id,
      )?.title ?? b.title,
      cover:
        ordered.findLast(
          (x): x is Extract<Entry, { kind: "cover" }> =>
            x.kind === "cover" && x.parent === b.id,
        )?.cover ?? b.cover,
      chapters: ordered
        .filter(
          (c): c is Extract<Entry, { kind: "chapter" }> =>
            c.kind === "chapter" && c.parent === b.id,
        )
        .map((c) => {
          const change =
            ordered.findLast(
              (r): r is Extract<Entry, { kind: "revision" }> =>
                r.kind === "revision" && r.parent === c.id,
            ) || c;
          return {
            ...c,
            title: change.title,
            points: change.points.split("\n").filter((t) => t.trim()),
            items: lessons.filter((x) => x.chapter === c.id),
          };
        }),
    }));
  for (const item of lessons.filter((x) => x.book.trim() && !x.chapter)) {
    let book = books.find((b) => b.title === item.book);
    if (!book) {
      book = {
        id: "saved-" + item.id,
        title: item.book,
        chapters: [],
        derived: true,
      };
      books.push(book);
    }
    book.chapters.push({
      id: item.id,
      title: item.theme,
      points: [item.body.split("。")[0]],
      items: [item],
      derived: true,
    });
  }
  return books;
}
export const progressDate = (chapter: Chapter) =>
  /^読書進捗（(\d{4}-\d{2}-\d{2})）$/.exec(chapter.title)?.[1];
export function dailyReadingProgress(chapters: Chapter[]) {
  const latest = new Map<string, { date: string; rate: number; time: number }>();
  for (const chapter of chapters) {
    if (chapter.derived) continue;
    const date = progressDate(chapter);
    if (!date) continue;
    const timestamp = Date.parse(date);
    if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== date)
      continue;
    const rate = chapter.points
      .map((point) =>
        /^進捗率[：:]\s*(\d{1,3}(?:\.\d+)?)\s*[%％]$/.exec(point.trim()),
      )
      .find(Boolean);
    if (!rate || Number(rate[1]) > 100) continue;
    const time = chapter.time ?? 0;
    if (time >= (latest.get(date)?.time ?? -Infinity))
      latest.set(date, { date, rate: Number(rate[1]), time });
  }
  return [...latest.values()].sort((a, b) => b.date.localeCompare(a.date));
}
export function readingProgress(chapters: Chapter[]) {
  return dailyReadingProgress(chapters)[0]?.rate;
}
export function chapterHeading(chapter: Chapter, index: number) {
  const numbered = /^(第[0-9０-９]+章)\s+(.+)$/.exec(chapter.title);
  return numbered
    ? { label: numbered[1], title: numbered[2] }
    : { label: `第${index + 1}章`, title: chapter.title };
}

type SearchItem = {
  kind: "本" | "章" | "教材";
  bookId?: string;
  book?: string;
  chapter?: string;
  title: string;
  href: string;
  content: string[];
};

function normalizeSearch(text: string) {
  return text.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
}

export function searchIndex(rows: Entry[], fallback: Book[] = []) {
  const stored = library(rows);
  const books = stored.length ? stored : fallback;
  const items: SearchItem[] = [];
  const currentLessons = new Set<string>();

  function addLessons(lessons: Lesson[], book?: Book, chapter?: Chapter) {
    for (const lesson of lessons) {
      const chapterTitle = chapter?.derived ? lesson.unit : chapter?.title ?? lesson.unit;
      const scope = chapter && !chapter.derived ? chapter.id : normalizeSearch(lesson.unit || "");
      const key = JSON.stringify([book?.id, scope, normalizeSearch(lesson.theme)]);
      if (currentLessons.has(key)) continue;
      currentLessons.add(key);
      const diagram = lesson.diagram;
      const diagramText = diagram?.type === "flow"
        ? [
            ...(diagram.overview ?? []),
            ...diagram.groups.flatMap((group) => [
              group.title, ...group.nodes.flatMap((node) => [node.label, node.detail ?? ""]),
            ]),
            ...diagram.frames.flatMap((frame) => [frame.title, frame.detail]),
          ]
        : diagram?.type === "steps" ? diagram.nodes : [];
      items.push({
        kind: "教材", title: lesson.theme, bookId: book?.id, book: book?.title,
        chapter: chapterTitle, href: "#lesson/" + encodeURIComponent(lesson.id),
        content: [lesson.body, lesson.question, lesson.note, lesson.quiz, lesson.answer, ...diagramText].filter(Boolean),
      });
    }
  }

  for (const book of books) {
    const href = "#book/" + encodeURIComponent(book.id);
    items.push({ kind: "本", title: book.title, bookId: book.id, href, content: [] });
    book.chapters.forEach((chapter, index) => {
      if (progressDate(chapter)) return;
      if (!chapter.derived) {
        items.push({
          kind: "章", title: chapter.title, bookId: book.id, book: book.title,
          href: href + "/" + encodeURIComponent(chapter.id ?? String(index)) + "/points",
          content: chapter.points,
        });
      }
      addLessons(chapter.items ?? [], book, chapter);
    });
  }
  addLessons(savedLessons(rows).filter((lesson) => !lesson.chapter && !lesson.book.trim()));
  return { books, items };
}

function searchSnippet(text: string, term: string) {
  const compact = text.replace(/\s+/g, " ").trim();
  const match = normalizeSearch(compact).indexOf(term);
  // Find the original character near the normalized match, preserving its spelling.
  let low = 0;
  let high = compact.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (normalizeSearch(compact.slice(0, middle)).length < match) low = middle + 1;
    else high = middle;
  }
  const start = Math.max(0, low - 28);
  const end = Math.min(compact.length, Math.max(start + 110, low + term.length + 20));
  return (start ? "…" : "") + compact.slice(start, end) + (end < compact.length ? "…" : "");
}

export function searchLibrary(index: ReturnType<typeof searchIndex>, query: string, bookId = "") {
  const terms = normalizeSearch(query).split(" ").filter(Boolean);
  if (!terms.length) return [];
  return index.items.flatMap((item) => {
    if (bookId && item.bookId !== bookId) return [];
    const fields = [item.title, item.book ?? "", item.chapter ?? "", ...item.content];
    const normalized = fields.map(normalizeSearch);
    if (!terms.every((term) => normalized.some((field) => field.includes(term)))) return [];
    const snippets = item.content.map((content, index) => ({
      content,
      matches: terms.filter((term) => normalized[index + 3].includes(term)),
    })).sort((a, b) => b.matches.length - a.matches.length);
    const best = snippets[0];
    return [{ ...item, snippet: best ? searchSnippet(best.content, best.matches[0] ?? "") : "" }];
  });
}
