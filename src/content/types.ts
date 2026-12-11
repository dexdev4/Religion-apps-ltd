// Shapes of the written content. References use USFM book ids, e.g. "GEN 1:1-3".

/** A run of whole chapters in one book. */
export interface Reading {
  book: string;
  from: number;
  to: number;
}

export type QuestionKind = 'story' | 'lesson' | 'scripture' | 'connection';

interface QuestionBase {
  id: string;
  kind: QuestionKind;
  /** Shown after answering. Should teach something, not just repeat the answer. */
  explain: string;
  /** Where to read more. */
  ref?: string;
  /** Set on questions about a book found only in Catholic Bibles, such as Tobit: shown only to those readers. */
  canon?: 'catholic';
}

/** Multiple choice. `answer` is the index of the right option. Options are shuffled on screen. */
export interface McQuestion extends QuestionBase {
  type: 'mc';
  prompt: string;
  options: string[];
  answer: number;
}

/** Put events in order. `items` are written in the correct order and shuffled on screen. */
export interface OrderQuestion extends QuestionBase {
  type: 'order';
  prompt: string;
  items: string[];
}

/** Fill the missing word in a verse. The verse text comes from the Bible, never from here. */
export interface ClozeQuestion extends QuestionBase {
  type: 'cloze';
  ref: string;
  /** The word that is blanked out. Must appear in the verse exactly once (case-insensitive). */
  blank: string;
  /** Wrong choices shown alongside the real word. */
  distractors: string[];
}

/** "Where is this verse found?" The verse is shown from the Bible text. */
export interface WhereQuestion extends QuestionBase {
  type: 'where';
  ref: string;
  /** Wrong references to choose from. */
  distractors: string[];
}

export type Question = McQuestion | OrderQuestion | ClozeQuestion | WhereQuestion;

export interface DayPlan {
  day: number;
  title: string;
  readings: Reading[];
  /** Two or three short paragraphs. */
  summary: string[];
  keyPassage: string;
  /** One or two sentences on why this passage matters. */
  keyNote: string;
  questions: Question[];
  /**
   * For readers of Catholic Bibles, on days whose reading includes a book only they have:
   * a paragraph on that reading, shown after the summary. Its questions carry `canon: 'catholic'`.
   */
  catholicSummary?: string[];
}

export interface MemoryVerse {
  id: string;
  ref: string;
  month: number;
  /** Day of the month it is introduced in the daily session. */
  introDay: number;
  /** Why it's worth knowing. */
  note: string;
}

export interface MonthPlan {
  month: number;
  title: string;
  theme: string;
  /** Chapters covered. Books only in one canon are filtered by the reader's choice. */
  readings: Reading[];
  /** Written content; absent for months still to be written. */
  days?: DayPlan[];
  memoryVerses?: MemoryVerse[];
  artifactId: string;
}

export interface Artifact {
  id: string;
  month: number;
  name: string;
  description: string;
  refs: string[];
  /** Whether a 3D model exists yet. */
  modeled: boolean;
}
