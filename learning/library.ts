import type { Book, Chapter, Entry } from "./types.js";
import { flow } from "./model.js";

// A diagram revision is appended as a lesson event. Keep the original identity
// and study history; only the latest valid diagram supersedes the old one.
export function savedLessons(rows: Entry[]) {
  const lessons = rows.filter((row) => row.kind === "lesson");
  const revisions = lessons
    .filter((row) => row.revisionOf && flow(row.diagram))
    .sort((a, b) => b.time - a.time || a.id.localeCompare(b.id));
  return lessons
    .filter((row) => !row.revisionOf)
    .map((row) => {
      const revision = revisions.find(
        (r) => r.revisionOf === row.id && r.chapter === row.chapter,
      );
      return revision ? { ...row, diagram: revision.diagram } : row;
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
export function readingProgress(chapters: Chapter[]) {
  let latestDate = "";
  let progress;
  for (const chapter of chapters) {
    const date = progressDate(chapter);
    if (!date || date < latestDate) continue;
    const rate = chapter.points
      .map((point) =>
        /^進捗率[：:]\s*(\d{1,3}(?:\.\d+)?)\s*[%％]$/.exec(point.trim()),
      )
      .find(Boolean);
    if (!rate || Number(rate[1]) > 100) continue;
    latestDate = date;
    progress = Number(rate[1]);
  }
  return progress;
}
export function chapterHeading(chapter: Chapter, index: number) {
  const numbered = /^(第[0-9０-９]+章)\s+(.+)$/.exec(chapter.title);
  return numbered
    ? { label: numbered[1], title: numbered[2] }
    : { label: `第${index + 1}章`, title: chapter.title };
}
