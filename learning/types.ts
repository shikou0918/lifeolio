type Stored = { id: string; time: number };

type BookInput = { kind: "book"; title: string; cover?: string };
type ChapterInput = ({ kind: "chapter" } | { kind: "revision" }) & {
  parent: string;
  title: string;
  points: string;
};
type CoverInput = { kind: "cover"; parent: string; cover: string };
type StudyInput = {
  kind: "study";
  parent: string;
  minutes: number;
  reply: string;
  result: boolean | null;
};
type RestInput = { kind: "rest" };

export type FlowDiagram = {
  type: "flow";
  groups: { title: string; nodes: { id: string; label: string; detail?: string }[] }[];
  frames: { title: string; detail: string; active: string[] }[];
};
export type Diagram = { type: "dns" } | { type: "steps"; nodes: string[] } | FlowDiagram;
export type LessonContent = {
  theme: string;
  body: string;
  quiz: string;
  answer: string;
  diagram?: Diagram | null;
  sample: boolean;
};
export type Question = {
  question: string;
  book: string;
  unit: string;
  position: string;
  note: string;
};
export type LessonInput = Question &
  LessonContent & { kind: "lesson"; chapter?: string; revisionOf?: string };
export type Lesson = LessonInput & Stored;
export type EntryInput =
  BookInput | ChapterInput | CoverInput | StudyInput | RestInput | LessonInput;
export type Entry = EntryInput & Stored;

export type Chapter = {
  id?: string;
  title: string;
  points: string[];
  items?: Lesson[];
  summary?: string;
  hint?: string;
  derived?: boolean;
};
export type Book = {
  id: string;
  title: string;
  cover?: string;
  chapters: Chapter[];
  derived?: boolean;
};
export type Config = { ai: boolean; cloud: boolean; signed: boolean };

export type ViewContext = {
  rows: () => Entry[];
  screen: (html: string) => void;
  go: (hash: string) => void;
  run: (task: () => void | Promise<void>) => Promise<void>;
  save: <T extends EntryInput>(
    control: HTMLElement,
    data: T,
  ) => Promise<T & Stored>;
};
