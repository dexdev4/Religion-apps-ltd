// The text side of the app's own voice: from Scripture text to the numbers the voice model reads.
//
// The model (Kitten TTS nano 0.8) reads phonemes, not letters. Turning English spelling into phonemes needs a
// pronouncing program that is too large and wrongly licensed to ship, so the phonemes for every sentence of the
// Bible text are worked out when the app is built (scripts/build-voice.mjs) and looked up here by a short key.
// Any other text falls back to a word-by-word pronouncing list made the same way.
//
// This file must stay free of imports: the build script loads it directly with Node.

/** Samples a second in the voice's audio. */
export const VOICE_SAMPLE_RATE = 24000;

/**
 * Longest piece of text read in one go. The model takes up to 400 symbols, but its working memory grows with the
 * length of the audio (about 9 MB a second), so long sentences are read in parts of up to about 12 seconds.
 */
export const MAX_CHUNK = 150;

// The model's symbols, in id order, exactly as Kitten TTS numbers them. Where a symbol appears twice the later
// id wins, as it does in Kitten's own code ('"' is 15, the apostrophe 176). \0 marks ids no text can produce.
const SYMBOLS =
  '$;:,.!?¡¿—…"«»"" ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz' +
  'ɑɐɒæɓʙβɔɕçɗɖðʤəɘɚɛɜɝ' +
  'ɞɟʄɡɠɢʛɦɧħɥʜɨɪʝɭɬɫɮʟ' +
  'ɱɯɰŋɳɲɴøɵɸθœɶʘɹɺɾɻʀʁ' +
  'ɽʂʃʈʧʉʊʋⱱʌɣɤʍχʎʏʑʐʒʔ' +
  'ʡʕʢǀǁǂǃˈˌːˑʼʴʰʱʲʷˠˤ˞' +
  "↓↑→↗↘'̩'ᵻ";

const SYMBOL_ID = new Map<string, number>();
Array.from(SYMBOLS).forEach((s, i) => SYMBOL_ID.set(s, i));

const START = 0;
const END = 10;
const PAD = 0;

/** Model input for one chunk's phonemes: start, the symbols (unknown ones dropped), end, pad. */
export function phonemeIds(phonemes: string): number[] {
  const ids = [START];
  for (const ch of phonemes) {
    const id = SYMBOL_ID.get(ch);
    if (id != null) ids.push(id);
  }
  ids.push(END, PAD);
  return ids;
}

/**
 * Text as the voice should read it: the printed small capitals as ordinary words, one kind of quote mark,
 * brackets as pauses, lower case (as the model was trained), single spaces.
 */
export function voiceText(raw: string): string {
  return raw
    .normalize('NFC')
    .replace(/\bLORD\b/g, 'Lord')
    .replace(/\bGOD\b/g, 'God')
    .replace(/[‘’ʼ′`]/g, "'")
    .replace(/[“”„«»″]/g, '"')
    // The model uses the ellipsis to mark the end of its input.
    .replace(/…|\.{3}/g, ',')
    .replace(/(\d)\s*[–—-]\s*(\d)/g, '$1 to $2')
    .replace(/[–—]+/g, ' — ')
    .replace(/[()[\]{}]/g, ', ')
    .replace(/&/g, ' and ')
    .replace(/[*_/\\|~^<>#=+@]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/([,;:])(?:\s*[,;:])+/g, '$1')
    .replace(/^[\s,;:]+/, '')
    .trim()
    .toLowerCase();
}

const CLOSERS = `"')`;

/** Index just past a sentence end at i (after any closing quotes), or -1 if the text doesn't end a sentence there. */
function sentenceEnd(text: string, i: number): number {
  if (!'.!?'.includes(text[i])) return -1;
  // Not inside a number such as 3.5.
  if (text[i] === '.' && /\d/.test(text[i - 1] ?? '') && /\d/.test(text[i + 1] ?? '')) return -1;
  let j = i + 1;
  while (j < text.length && CLOSERS.includes(text[j])) j++;
  return j >= text.length || /\s/.test(text[j]) ? j : -1;
}

/** Adds a comma where a chunk stops without punctuation, so the voice doesn't trail off (as Kitten does). */
function endWithPunctuation(chunk: string): string {
  const body = chunk.replace(/["']+$/, '');
  return /[.!?,;:]$/.test(body) ? chunk : `${chunk},`;
}

/** Splits a sentence that is too long at its commas and semicolons, then at spaces. */
function splitLong(sentence: string): string[] {
  if (sentence.length <= MAX_CHUNK) return [sentence];
  const clauses = sentence.match(/[^,;:—]+[,;:—]*["']*\s*/g) ?? [sentence];
  const out: string[] = [];
  let cur = '';
  const flush = () => {
    if (cur.trim()) out.push(cur.trim());
    cur = '';
  };
  for (const clause of clauses) {
    if ((cur + clause).trim().length <= MAX_CHUNK) {
      cur += clause;
      continue;
    }
    flush();
    if (clause.trim().length <= MAX_CHUNK) {
      cur = clause;
      continue;
    }
    for (const word of clause.trim().split(' ')) {
      if (cur && (cur + ' ' + word).length > MAX_CHUNK) flush();
      cur = cur ? `${cur} ${word}` : word;
    }
  }
  flush();
  return out;
}

/** The pieces the voice reads one at a time: sentences, with long ones split at their pauses. */
export function voiceChunks(raw: string): string[] {
  const text = voiceText(raw);
  const sentences: string[] = [];
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const end = sentenceEnd(text, i);
    if (end < 0) continue;
    sentences.push(text.slice(start, end));
    start = end;
    i = end - 1;
  }
  if (start < text.length) sentences.push(text.slice(start));
  return sentences
    .map((s) => s.trim())
    .filter((s) => /[a-z0-9]/.test(s))
    .flatMap(splitLong)
    .map(endWithPunctuation);
}

/** A short key for a chunk of text (32-bit FNV-1a in base 36), used to find its phonemes. */
export function chunkKey(chunk: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < chunk.length; i++) {
    h ^= chunk.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36);
}

// ---------- Word by word, for text the build didn't see ----------

const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
  'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

/** 153 → "one hundred fifty three" (American style, as the voice speaks). */
export function numberWords(n: number): string {
  if (!Number.isFinite(n) || n < 0 || n >= 1e9) return String(n).split('').map((d) => ONES[Number(d)] ?? '').join(' ');
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? ` ${ONES[n % 10]}` : '');
  if (n < 1000) return `${ONES[Math.floor(n / 100)]} hundred` + (n % 100 ? ` ${numberWords(n % 100)}` : '');
  for (const [size, name] of [[1e6, 'million'], [1e3, 'thousand']] as const) {
    if (n >= size) return `${numberWords(Math.floor(n / size))} ${name}` + (n % size ? ` ${numberWords(n % size)}` : '');
  }
  return String(n);
}

/** Every word the word-by-word fallback needs, so the build can include it in the pronouncing list. */
export function fallbackWords(chunk: string): string[] {
  return (
    chunk
      .replace(/(\d),(\d{3})/g, '$1$2')
      .replace(/\d+/g, (d) => ` ${numberWords(Number(d))} `)
      .match(/[a-z]+(?:'[a-z]+)*/g) ?? []
  );
}

/**
 * Phonemes for a chunk the build didn't see, word by word from the pronouncing list (words not in it are left
 * out). Punctuation is kept, as the pauses matter.
 */
export function fallbackPhonemes(chunk: string, lexicon: Record<string, string>): string {
  const text = chunk.replace(/(\d),(\d{3})/g, '$1$2').replace(/\d+/g, (d) => ` ${numberWords(Number(d))} `);
  const out: string[] = [];
  for (const m of text.matchAll(/[a-z]+(?:'[a-z]+)*|[.,;:!?"—]/g)) {
    const t = m[0];
    if (/^[a-z]/.test(t)) {
      const p = lexicon[t] ?? lexicon[t.replace(/'s$/, '')];
      if (p) out.push(p);
    } else out.push(t);
  }
  return out.join(' ');
}
