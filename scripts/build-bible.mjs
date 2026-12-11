// Converts the World English Bible USFM sources (downloaded by fetch-bible.sh)
// into compact JSON files the app loads one book at a time.
//
// Output:
//   public/bible/<ID>.json   { id, chapters: Block[][] }
//   src/data/verseCounts.json { <ID>: [versesInChapter1, ...] }
//
// A chapter is a list of blocks:
//   { k: 'p', s: Seg[] }        prose paragraph
//   { k: 'q', i: 1|2|3, s: Seg[] } poetry line (indent level)
//   { k: 'd', s: Seg[] }        psalm title
//   { k: 'h', x: string }       heading (e.g. "BOOK 1", a speaker in Song of Songs)
//   { k: 'b' }                  stanza break
// A Seg is [verse, text]: verse is the verse number where a verse starts,
// a label such as "15-16" for a combined verse, or 0 for text continuing the previous verse.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = path.join(root, '.bible-src');
const meta = JSON.parse(fs.readFileSync(path.join(root, 'src/data/books.json'), 'utf8'));

// Every book comes from the Catholic edition except the Protestant Esther and Daniel.
const sourceFor = (id) => (id === 'EST' || id === 'DAN' ? 'engwebu' : 'eng-web-c');

function findFile(edition, id) {
  const dir = path.join(srcDir, edition);
  const file = fs.readdirSync(dir).find((f) => f.endsWith('.usfm') && f.includes(`-${id}`));
  if (!file) throw new Error(`No USFM file for ${id} in ${edition}`);
  return path.join(dir, file);
}

function cleanInline(text) {
  return text
    .replace(/\\f\s.*?\\f\*/g, '') // footnotes
    .replace(/\\x\s.*?\\x\*/g, '') // cross references
    .replace(/\\\+?w\s+([^|\\]*?)\|[^\\]*?\\\+?w\*/g, '$1') // \w word|strong="..."\w*
    .replace(/\\\+?w\s+([^\\]*?)\\\+?w\*/g, '$1')
    // Character styles: keep the text. An opening marker owns the space after it; a closing
    // marker does not, or "only born\wj* \wj Son" (around a removed footnote) would become "bornSon".
    .replace(/\\\+?(wj|add|qs|bk|nd|it|bd|sc|em|wh)\*/g, '')
    .replace(/\\\+?(wj|add|qs|bk|nd|it|bd|sc|em|wh)\s?/g, '')
    .replace(/\\[a-z]+[0-9]?\*?/g, '') // anything left over
    .replace(/([’”])\s+(?=[’”])/g, '$1') // nested closing quotes sit together, as elsewhere in the text
    .replace(/([,;:])(?=[A-Za-z])/g, '$1 ') // a footnote removed from "trumpets,\f ...\f*and" (1 Macc 4:40)
    .replace(/\s+/g, ' ');
}

function convertBook(id) {
  const raw = fs.readFileSync(findFile(sourceFor(id), id), 'utf8');
  // Join everything onto marker boundaries: split into tokens that start with a paragraph-level marker.
  const lines = raw.replace(/\r/g, '').split('\n');
  const chapters = [];
  let chapter = null;
  let block = null;
  let currentVerse = null;
  let pending = []; // headings waiting for the content they introduce

  const flush = () => {
    if (chapter && pending.length) { chapter.push(...pending); pending = []; }
  };
  const pushBlock = (b) => {
    if (!chapter) return;
    flush();
    chapter.push(b);
    block = b.s ? b : null;
  };
  const addText = (verse, text) => {
    const t = cleanInline(text);
    if (pending.length) { flush(); block = null; }
    if (!t.trim() && verse === 0) return;
    if (!block) pushBlock({ k: 'p', s: [] });
    const segs = block.s;
    if (verse === 0 && segs.length) {
      segs[segs.length - 1][1] += t;
    } else {
      segs.push([verse, t]);
    }
  };

  // Handle a run of text that may contain \v markers.
  const addRun = (text) => {
    const parts = text.split(/\\v\s+/);
    if (parts[0].trim()) addText(0, parts[0]);
    for (let i = 1; i < parts.length; i++) {
      const m = parts[i].match(/^(\d+(?:-\d+)?[a-z]?)\s?([\s\S]*)$/);
      if (!m) continue;
      const label = /^\d+$/.test(m[1]) ? Number(m[1]) : m[1];
      currentVerse = label;
      addText(label, m[2]);
    }
  };

  for (const line of lines) {
    const m = line.match(/^\\([a-z]+[0-9]?)\s?(.*)$/);
    if (!m) {
      if (line.trim() && chapter) addRun(line);
      continue;
    }
    const [, marker, rest] = m;
    switch (marker) {
      case 'c':
        chapter = [];
        chapters.push(chapter);
        flush();
        block = null;
        currentVerse = null;
        break;
      case 'p': case 'm': case 'pi1': case 'pi': case 'nb': case 'li1': case 'li': case 'mi': case 'pc':
        if (!chapter) break;
        pushBlock({ k: 'p', s: [] });
        if (rest.trim()) addRun(rest);
        break;
      case 'q1': case 'q': case 'q2': case 'q3': {
        if (!chapter) break;
        const i = marker === 'q2' ? 2 : marker === 'q3' ? 3 : 1;
        pushBlock({ k: 'q', i, s: [] });
        if (rest.trim()) addRun(rest);
        break;
      }
      case 'd':
        if (!chapter) break;
        pushBlock({ k: 'd', s: [] });
        if (rest.trim()) addRun(rest);
        break;
      case 'ms1': case 'ms': case 's1': case 's': case 'sp': case 'qa': {
        const x = cleanInline(rest).trim();
        if (x) {
          // Held until the next content, so a heading just before \c lands in the new chapter.
          pending.push({ k: 'h', x });
          block = null;
        }
        break;
      }
      case 'b':
        if (chapter) { flush(); chapter.push({ k: 'b' }); block = null; }
        break;
      case 'v':
        if (chapter) addRun('\\v ' + rest);
        break;
      default:
        // Book titles, introductions, chapter labels etc. are not needed in the reader.
        break;
    }
  }

  // Tidy: trim text, drop empty blocks.
  const out = chapters.map((ch) =>
    ch
      .map((b) => {
        if (!b.s) return b;
        b.s = b.s.map(([v, t]) => [v, t.replace(/\s+/g, ' ').replace(/^ /, '')]).filter(([v, t]) => v !== 0 || t.trim());
        b.s.forEach((seg) => { seg[1] = seg[1].replace(/\s+$/, ''); });
        return b;
      })
      .filter((b) => !b.s || b.s.length)
  );
  return out;
}

function verseCounts(chapters) {
  return chapters.map((ch) => {
    let max = 0;
    for (const b of ch) {
      if (!b.s) continue;
      for (const [v] of b.s) {
        if (typeof v === 'number') max = Math.max(max, v);
        else if (typeof v === 'string') max = Math.max(max, ...v.split('-').map((n) => parseInt(n, 10)));
      }
    }
    return max;
  });
}

const outDir = path.join(root, 'public/bible');
fs.mkdirSync(outDir, { recursive: true });
const counts = {};
let total = 0;
for (const book of meta.books) {
  const chapters = convertBook(book.id);
  fs.writeFileSync(path.join(outDir, `${book.id}.json`), JSON.stringify({ id: book.id, chapters }));
  counts[book.id] = verseCounts(chapters);
  total += counts[book.id].reduce((a, b) => a + b, 0);
}
fs.writeFileSync(path.join(root, 'src/data/verseCounts.json'), JSON.stringify(counts));
console.log(`Wrote ${meta.books.length} books, ${total} verses (both canons, Esther/Daniel counted twice).`);
