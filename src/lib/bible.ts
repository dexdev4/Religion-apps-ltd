import booksData from '../data/books.json';
import verseCounts from '../data/verseCounts.json';

export type Canon = 'catholic' | 'protestant';

export interface BookMeta {
  id: string;
  name: string;
  abbr: string;
  testament: 'OT' | 'NT';
  canon: 'both' | 'catholic' | 'protestant';
}

/** [verse, text]: verse is a number, a label like "15-16", or 0 for a continuation. */
export type Seg = [number | string, string];
export type Block =
  | { k: 'p'; s: Seg[] }
  | { k: 'q'; i: number; s: Seg[] }
  | { k: 'd'; s: Seg[] }
  | { k: 'h'; x: string }
  | { k: 'b' };

export interface BookData {
  id: string;
  chapters: Block[][];
}

const books = booksData.books as BookMeta[];
const byId = new Map(books.map((b) => [b.id, b]));
const counts = verseCounts as Record<string, number[]>;

export const TRANSLATION = {
  name: 'World English Bible',
  short: 'WEB',
  note: 'The World English Bible is in the public domain. Catholic edition (73 books) and Updated edition (66 books), from eBible.org.',
};

export function bookOrder(canon: Canon): BookMeta[] {
  return booksData.order[canon].map((id) => byId.get(id)!);
}

export function getBook(id: string): BookMeta | undefined {
  return byId.get(id);
}

/** Esther and Daniel have longer Catholic editions with the Greek sections. */
export function editionFor(id: string, canon: Canon): string {
  if (canon === 'catholic') {
    if (id === 'EST') return 'ESG';
    if (id === 'DAN') return 'DAG';
  } else {
    if (id === 'ESG') return 'EST';
    if (id === 'DAG') return 'DAN';
  }
  return id;
}

export function bookName(id: string): string {
  return byId.get(id)?.name ?? id;
}

export function chapterCount(id: string): number {
  return counts[id]?.length ?? 0;
}

export function verseCount(id: string, chapter: number): number {
  return counts[id]?.[chapter - 1] ?? 0;
}

// ---------- References ----------

export interface Ref {
  book: string;
  chapter: number;
  verse?: number;
  endChapter?: number;
  endVerse?: number;
}

/**
 * Parses "GEN 1:1", "GEN 1:1-3", "EXO 20:1-17", "GEN 1-3", "GEN 31:55-32:2", "GEN 3".
 */
export function parseRef(s: string): Ref {
  const m = s.trim().match(/^([1-3]?[A-Z]{2,3})\s+(\d+)(?::(\d+))?(?:-(\d+)(?::(\d+))?)?$/);
  if (!m) throw new Error(`Bad reference: ${s}`);
  const [, book, c, v, e1, e2] = m;
  const ref: Ref = { book, chapter: Number(c) };
  if (v) {
    ref.verse = Number(v);
    if (e1 && e2) {
      ref.endChapter = Number(e1);
      ref.endVerse = Number(e2);
    } else if (e1) {
      ref.endVerse = Number(e1);
    }
  } else if (e1) {
    ref.endChapter = Number(e1);
  }
  return ref;
}

export function formatRef(input: string | Ref, opts: { abbr?: boolean } = {}): string {
  const r = typeof input === 'string' ? parseRef(input) : input;
  const meta = byId.get(r.book);
  const name = opts.abbr ? meta?.abbr ?? r.book : meta?.name ?? r.book;
  if (r.verse == null) {
    return r.endChapter ? `${name} ${r.chapter}–${r.endChapter}` : `${name} ${r.chapter}`;
  }
  let out = `${name} ${r.chapter}:${r.verse}`;
  if (r.endChapter) out += `–${r.endChapter}:${r.endVerse}`;
  else if (r.endVerse) out += `–${r.endVerse}`;
  return out;
}

/** Lists every [chapter, verse] a reference covers. */
export function expandRef(input: string | Ref): Array<[number, number]> {
  const r = typeof input === 'string' ? parseRef(input) : input;
  const out: Array<[number, number]> = [];
  const startC = r.chapter;
  const endC = r.endChapter ?? r.chapter;
  for (let c = startC; c <= endC; c++) {
    const first = c === startC && r.verse ? r.verse : 1;
    let last = verseCount(r.book, c);
    if (c === endC) {
      if (r.endVerse) last = r.endVerse;
      else if (r.verse && !r.endChapter) last = r.verse;
    }
    for (let v = first; v <= last; v++) out.push([c, v]);
  }
  return out;
}

export function refExists(input: string): boolean {
  try {
    const r = parseRef(input);
    if (!byId.has(r.book)) return false;
    const endC = r.endChapter ?? r.chapter;
    if (r.chapter < 1 || endC > chapterCount(r.book) || endC < r.chapter) return false;
    if (r.verse != null) {
      if (r.verse < 1 || r.verse > verseCount(r.book, r.chapter)) return false;
      if (r.endVerse != null) {
        if (r.endVerse > verseCount(r.book, endC)) return false;
        if (!r.endChapter && r.endVerse < r.verse) return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

// ---------- Loading text ----------

const cache = new Map<string, Promise<BookData>>();
let loader: (id: string) => Promise<BookData> = async (id) => {
  const res = await fetch(`${import.meta.env.BASE_URL}bible/${id}.json`);
  if (!res.ok) throw new Error(`Could not load ${id}`);
  return res.json();
};

/** Lets tests read the JSON files from disk instead of fetching them. */
export function setBookLoader(fn: (id: string) => Promise<BookData>) {
  loader = fn;
  cache.clear();
}

export function loadBook(id: string): Promise<BookData> {
  let p = cache.get(id);
  if (!p) {
    p = loader(id).catch((err) => {
      cache.delete(id);
      throw err;
    });
    cache.set(id, p);
  }
  return p;
}

const verseIndexCache = new WeakMap<BookData, Map<string, string>>();

function verseIndex(book: BookData): Map<string, string> {
  let idx = verseIndexCache.get(book);
  if (idx) return idx;
  idx = new Map();
  book.chapters.forEach((blocks, ci) => {
    let current: string | null = null;
    for (const b of blocks) {
      if (!('s' in b)) continue;
      for (const [v, t] of b.s) {
        if (v !== 0) current = `${ci + 1}:${String(v).split('-')[0]}`;
        if (!current || !t) continue;
        const prev = idx.get(current);
        idx.set(current, prev ? `${prev} ${t}` : t);
      }
    }
  });
  verseIndexCache.set(book, idx);
  return idx;
}

export interface VerseText {
  chapter: number;
  verse: number;
  text: string;
}

export async function getPassage(input: string | Ref): Promise<VerseText[]> {
  const r = typeof input === 'string' ? parseRef(input) : input;
  const book = await loadBook(r.book);
  const idx = verseIndex(book);
  return expandRef(r).map(([chapter, verse]) => ({ chapter, verse, text: idx.get(`${chapter}:${verse}`) ?? '' }));
}

export async function getText(input: string | Ref): Promise<string> {
  const verses = await getPassage(input);
  return verses.map((v) => v.text).join(' ').replace(/\s+/g, ' ').trim();
}
