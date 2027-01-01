type Stored = { id: string; time: number };

type BookInput = { kind: "book"; title: string; cover?: string };
type BookTitleInput = { kind: "book-title"; parent: string; title: string };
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
export type ReadingTarget = {
  title: string; deadline: string; reason: string; outcome: string;
  scope: "通読" | "重点章"; track: "technical" | "parallel";
  url?: string;
};
export type CoachAdviceInput = {
  kind: "coach-advice"; targetDate: string; bookId: string | null;
  minutes: number; sessions: number; progressTarget?: number;
  feedback: string; task: string; basis: string; basedOn: string[];
};
export type ReadingPlanInput = { kind: "reading-plan"; goal: string; targets: ReadingTarget[] };
export type SessionInput = { kind: "session"; bookId: string | null; seconds: number; studyDay: number; method?: "timer" | "manual" };
export type ActiveTimer = {
  id: string; bookId: string | null; bookTitle: string; elapsedMs: number;
  startedAt: number | null; revision: number;
};
export type TimerSnapshot = { active: ActiveTimer | null; now: number; finished?: boolean };

export type FlowDiagram = {
  type: "flow";
  sequence?: {
    left: string;
    right: string;
    applications?: [string, string];
    messages: { from: "left" | "right"; label: string; phase?: string }[];
  };
  overview?: string[];
  exchanges?: {
    client: string;
    clientStack?: { resolver: string; kernel: string; webSocket: string };
    hub: string;
    branch: string;
    service: string;
    query: string;
    result: string;
    request: string;
    levels: { node: string; query: string; result: string }[];
  };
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
  LessonContent & { kind: "lesson"; chapter?: string; revisionOf?: string; mergedFrom?: string; rename?: true };
export type Lesson = LessonInput & Stored & { previousIds?: string[] };
export type CardDebit = { card: string; yen: number };
export type MoneyMonthInput = {
  kind: "money-month";
  month: string;
  checkedOn: string;
  source: "bank" | "money-forward" | "manual";
  status: "provisional" | "confirmed";
  cards: CardDebit[];
};
export type MoneyBudgetInput = {
  kind: "money-budget";
  ideal: number | null;
  limit: number | null;
};
export type MoneyGoalInput = {
  kind: "money-goal";
  year: number;
  assetMust: number;
  assetWant: number;
  cashMust?: number;
  cashWant?: number;
  contributions?: { label: string; yen: number }[];
  /** Legacy fields remain readable for events saved before contribution labels were editable. */
  nisaMonthly?: number;
  idecoMonthly?: number;
};
export type MoneyAssetInput = {
  kind: "money-assets";
  checkedOn: string;
  source: MoneyMonthInput["source"];
  total: number;
  cash: number;
  funds: number;
  pension: number;
  cashPartialAsOf?: string;
};
type BudgetLine = { label: string; yen: number };
export type MoneyPlanInput = {
  kind: "money-plan";
  year: number;
  fromMonth: number;
  income: number;
  annual: BudgetLine[];
  fixed: BudgetLine[];
  variable: BudgetLine[];
  saving: BudgetLine[];
  reductions: BudgetLine[];
};
export type MoneyCashflowInput = {
  kind: "money-cashflow";
  bank: { label: string; yen: number }[];
  card: { label: string; yen: number }[];
  income: { from: string; yen: number; commuteYen?: number };
  overrides: { month: string; yen: number }[];
};
export type EntryInput =
  BookInput | BookTitleInput | ChapterInput | CoverInput | StudyInput | RestInput | LessonInput | SessionInput | ReadingPlanInput | CoachAdviceInput | MoneyMonthInput | MoneyBudgetInput | MoneyGoalInput | MoneyAssetInput | MoneyCashflowInput | MoneyPlanInput;
export type Entry = EntryInput & Stored;

export type Chapter = {
  id?: string;
  time?: number;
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
