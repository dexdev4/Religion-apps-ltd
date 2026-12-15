// Works out how the app's own voice pronounces every sentence of the Bible text, so the app needs no
// pronouncing program of its own (see src/lib/voiceText.ts).
//
// Run after the Bible text changes:   npm run voice:build
// Needs Python 3 with:                pip install phonemizer-fork espeakng-loader
//
// Output:
//   public/voice/ph/<ID>.json   { <chunk key>: "<phonemes>" } for every chunk of every verse and chapter heading
//   public/voice/lexicon.json   { <word>: "<phonemes>" } for text the build didn't see (read word by word)
//
// The phonemes come from espeak-ng, run here at build time only; nothing of it ships in the app.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chunkKey, fallbackWords, numberWords, voiceChunks } from '../src/lib/voiceText.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bibleDir = path.join(root, 'public/bible');
const outDir = path.join(root, 'public/voice');
const meta = JSON.parse(fs.readFileSync(path.join(root, 'src/data/books.json'), 'utf8'));
const nameOf = new Map(meta.books.map((b) => [b.id, b.name]));

/** The texts the app reads aloud for a book: each chapter's heading, then each verse (as bible.ts builds them). */
function bookTexts(id) {
  const book = JSON.parse(fs.readFileSync(path.join(bibleDir, `${id}.json`), 'utf8'));
  const texts = [];
  book.chapters.forEach((blocks, ci) => {
    // Must match chapterParts() in readAloud.ts.
    texts.push(`${nameOf.get(id) ?? id}, chapter ${ci + 1}.`);
    const verses = new Map();
    let current = null;
    for (const b of blocks) {
      if (!('s' in b)) continue;
      for (const [v, t] of b.s) {
        if (v !== 0) current = `${String(v).split('-')[0]}`;
        if (!current || !t) continue;
        verses.set(current, verses.has(current) ? `${verses.get(current)} ${t}` : t);
      }
    }
    texts.push(...verses.values());
  });
  return texts;
}

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'scripture-voice-'));
const books = fs.readdirSync(bibleDir).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort();
const input = {};
const words = new Set();
let count = 0;
for (const id of books) {
  const chunks = new Map();
  for (const text of bookTexts(id)) {
    for (const chunk of voiceChunks(text)) {
      const key = chunkKey(chunk);
      const seen = chunks.get(key);
      if (seen && seen !== chunk) throw new Error(`Two chunks of ${id} share the key ${key}:\n${seen}\n${chunk}`);
      chunks.set(key, chunk);
      for (const w of fallbackWords(chunk)) words.add(w);
    }
  }
  input[id] = Object.fromEntries(chunks);
  count += chunks.size;
}
// Numbers the word-by-word reading may need (chapter and verse numbers, years, counts).
for (let n = 0; n <= 100; n++) for (const w of numberWords(n).split(' ')) words.add(w);
for (const w of ['hundred', 'thousand', 'million', 'chapter', 'verse', 'verses', 'to', 'and']) words.add(w);

fs.writeFileSync(path.join(work, 'input.json'), JSON.stringify({ books: input, words: [...words].sort() }));
console.log(`${count} chunks in ${books.length} books, ${words.size} words. Working out pronunciations…`);
const python = process.env.PYTHON || 'python3';
execFileSync(python, ['-I', path.join(root, 'scripts/voice_phonemes.py'), path.join(work, 'input.json'), path.join(work, 'output.json')], {
  stdio: 'inherit',
});
const output = JSON.parse(fs.readFileSync(path.join(work, 'output.json'), 'utf8'));

fs.rmSync(path.join(outDir, 'ph'), { recursive: true, force: true });
fs.mkdirSync(path.join(outDir, 'ph'), { recursive: true });
let bytes = 0;
for (const id of books) {
  const table = output.books[id];
  const missing = Object.keys(input[id]).filter((k) => !table[k]);
  if (missing.length) throw new Error(`${id}: no phonemes for ${missing.length} chunks, e.g. "${input[id][missing[0]]}"`);
  const json = JSON.stringify(table);
  bytes += json.length;
  fs.writeFileSync(path.join(outDir, 'ph', `${id}.json`), json);
}
fs.writeFileSync(path.join(outDir, 'lexicon.json'), JSON.stringify(output.lexicon));
fs.rmSync(work, { recursive: true, force: true });
console.log(`Wrote public/voice/ph (${(bytes / 1e6).toFixed(1)} MB) and a lexicon of ${Object.keys(output.lexicon).length} words.`);
