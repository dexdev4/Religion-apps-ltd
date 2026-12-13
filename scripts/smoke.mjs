// Walks through the main screens in a headless browser and saves screenshots to screenshots/.
// Run `npm run build` first. Needs Playwright with Chromium (npm i -D playwright && npx playwright install chromium).

import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { preview } from 'vite';

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  console.error('Playwright is not installed. Run: npm i -D playwright && npx playwright install chromium');
  process.exit(1);
}

const OUT = 'screenshots';
mkdirSync(OUT, { recursive: true });

const server = await preview({ preview: { port: 4179, strictPort: true }, logLevel: 'warn' });
const BASE = 'http://localhost:4179/';
const browser = await chromium.launch();
const problems = [];

async function newPage({ state, dark = false } = {}) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    colorScheme: dark ? 'dark' : 'light',
    serviceWorkers: 'block',
  });
  if (state) {
    await context.addInitScript((s) => localStorage.setItem('scripture-year', JSON.stringify({ state: s, version: 1 })), state);
  }
  const page = await context.newPage();
  page.on('console', (m) => m.type() === 'error' && problems.push(`console: ${m.text()}`));
  page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
  return page;
}

const shot = (page, name, full = false) => page.screenshot({ path: `${OUT}/${name}.png`, fullPage: full });
const go = async (page, hash, query = '') => {
  await page.goto(`${BASE}${query}#${hash}`);
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(300);
};

const settings = (extra = {}) => ({
  canon: 'catholic', onboarded: true, textSize: 'md', theme: 'system', preview: false, dateOverride: null, ...extra,
});
const base = { days: {}, activity: {}, cards: {}, memory: {}, customVerses: [], reviews: {} };

// 1. First visit: onboarding.
{
  const page = await newPage();
  await go(page, '/', '?date=2026-12-10');
  await shot(page, '01-welcome');
  await page.getByRole('button', { name: /Get started/ }).click();
  await page.getByRole('button', { name: /Catholic/ }).click();
  await shot(page, '02-choose-bible');
  await page.getByRole('button', { name: /Continue/ }).click();
  await page.getByRole('button', { name: /Begin/ }).click();
  await page.waitForTimeout(300);
  await shot(page, '03-today-before-launch', true);
  await page.getByRole('button', { name: /Preview January now/ }).click();
  await page.waitForTimeout(300);
  await shot(page, '04-today-preview', true);
  await page.context().close();
}

// 2. A daily session on January 1.
{
  const page = await newPage({ state: { ...base, settings: settings({ dateOverride: '2027-01-01' }) } });
  await go(page, '/session/2027-01-01');
  await shot(page, '05-session-summary', true);
  await page.getByRole('button', { name: /^Continue/ }).click();
  await page.waitForTimeout(600);
  await shot(page, '06-session-passage');
  await page.getByRole('button', { name: /Start the quiz/ }).click();
  await shot(page, '07-quiz-question');
  const nextButton = page.getByRole('button', { name: /Next question|On to the memory verse|Finish/ });
  for (let q = 0; q < 12; q++) {
    for (let k = 0; k < 8 && !(await nextButton.isVisible()); k++) {
      await page.locator('button.option:not([disabled])').first().click();
    }
    if (q === 0) await shot(page, '08-quiz-feedback', true);
    const label = await nextButton.textContent();
    await nextButton.click();
    if (!/Next question/.test(label ?? '')) break;
  }
  await page.waitForTimeout(500);
  await shot(page, '09-memory-verse', true);
  // Type the first letter of each word in GEN 1:1.
  await page.getByRole('button', { name: /I've read it/ }).click().catch(() => {});
  const input = page.locator('input.type-input').first();
  if (await input.count()) {
    await input.focus();
    await page.keyboard.type('ItbGcthate');
    await page.waitForTimeout(300);
    await shot(page, '10-memory-verse-typed', true);
  }
  await page.getByRole('button', { name: /Skip for today/ }).click().catch(() => {});
  await page.waitForTimeout(300);
  await shot(page, '11-session-done');
  await page.context().close();
}

// 3. The other tabs, part-way through January.
{
  const days = {};
  const activity = {};
  for (let d = 1; d <= 9; d++) {
    if (d === 4) continue;
    const k = `2027-01-${String(d).padStart(2, '0')}`;
    days[k] = { completedOn: k, correct: 5, total: 6 };
    activity[k] = true;
  }
  const memory = { 'jan-gen-1-1': { status: 'review', due: '2027-01-12', interval: 3, reps: 3, lapses: 0, last: '2027-01-09', startedOn: '2027-01-01' } };
  const state = { ...base, days, activity, memory, settings: settings({ dateOverride: '2027-01-10' }) };
  const page = await newPage({ state });
  await go(page, '/');
  await shot(page, '12-today-january', true);
  await go(page, '/read');
  await shot(page, '13-reader-books');
  await go(page, '/read/GEN/1');
  await page.waitForTimeout(500);
  await shot(page, '14-reader-genesis-1');
  await go(page, '/read/PSA/23');
  await page.waitForTimeout(500);
  await shot(page, '15-reader-psalm-23');
  // Tapping a verse number opens that verse, not another one in the chapter.
  await page.getByRole('button', { name: 'Verse 4' }).evaluate((el) => el.click());
  const sheetTitle = await page.locator('.sheet h2, .sheet h1, .sheet .title-md').first().textContent();
  if (!/23:4$/.test(sheetTitle?.trim() ?? '')) throw new Error(`Tapped Psalm 23:4 but the sheet shows "${sheetTitle}"`);
  await page.waitForTimeout(400);
  await shot(page, '15b-reader-verse-sheet');
  await go(page, '/memorize');
  await shot(page, '16-memorize', true);
  await go(page, '/progress');
  await shot(page, '17-progress', true);
  await go(page, '/settings');
  await shot(page, '18-settings', true);
  await page.context().close();
}

// 4. The month review and the collection.
{
  const state = {
    ...base,
    reviews: { '2027-01': { best: 96, tier: 'gold', takenOn: '2027-01-30', attempts: 1 } },
    settings: settings({ dateOverride: '2027-01-30' }),
  };
  const page = await newPage({ state });
  await go(page, '/review/2027-01');
  await shot(page, '19-review-intro');
  await go(page, '/collection');
  await page.waitForTimeout(2500);
  await shot(page, '20-collection-shelf', true);
  await go(page, '/collection/1');
  await page.waitForTimeout(2500);
  await shot(page, '21-collection-tablets');
  await go(page, '/collection/2');
  await page.waitForTimeout(2000);
  await shot(page, '22-collection-veiled');
  await page.context().close();
}

// 5. Dark mode.
{
  const page = await newPage({ dark: true, state: { ...base, settings: settings({ dateOverride: '2027-01-10' }) } });
  await go(page, '/');
  await shot(page, '23-today-dark');
  await go(page, '/session/2027-01-10');
  await shot(page, '24-session-dark');
  await page.context().close();
}

// 6. February: a session, the lampstand, and the leap day.
{
  const state = {
    ...base,
    reviews: {
      '2027-01': { best: 96, tier: 'gold', takenOn: '2027-01-30', attempts: 1 },
      '2027-02': { best: 88, tier: 'silver', takenOn: '2027-02-27', attempts: 2 },
    },
    settings: settings({ dateOverride: '2027-02-14' }),
  };
  const page = await newPage({ state });
  await go(page, '/');
  await shot(page, '25-today-february', true);
  await go(page, '/session/2027-02-14');
  await shot(page, '26-session-february', true);
  await go(page, '/collection');
  await page.waitForTimeout(2500);
  await shot(page, '27-collection-two-earned', true);
  await go(page, '/collection/2');
  await page.waitForTimeout(2500);
  await shot(page, '28-collection-lampstand');
  await page.context().close();
}
{
  // February 29, 2028, with a few earlier February days still to do.
  const days = {};
  for (let d = 1; d <= 28; d++) {
    if (d === 9 || d === 23) continue;
    days[`2028-02-${String(d).padStart(2, '0')}`] = { completedOn: `2028-02-${String(d).padStart(2, '0')}`, correct: 5, total: 6 };
  }
  const activity = Object.fromEntries(Object.keys(days).map((k) => [k, true]));
  const page = await newPage({ state: { ...base, days, activity, settings: settings({ dateOverride: '2028-02-29' }) } });
  await go(page, '/');
  await shot(page, '29-today-leap-day', true);
  await go(page, '/progress');
  await shot(page, '30-progress-leap-day', true);
  await page.context().close();
}

// 7. March: Joshua's farewell and the ram's-horn trumpet.
{
  const state = {
    ...base,
    reviews: {
      '2027-01': { best: 96, tier: 'gold', takenOn: '2027-01-30', attempts: 1 },
      '2027-02': { best: 88, tier: 'silver', takenOn: '2027-02-27', attempts: 2 },
      '2027-03': { best: 71, tier: 'bronze', takenOn: '2027-03-30', attempts: 1 },
    },
    settings: settings({ dateOverride: '2027-03-22' }),
  };
  const page = await newPage({ state });
  await go(page, '/');
  await shot(page, '31-today-march', true);
  await go(page, '/session/2027-03-22');
  await shot(page, '32-session-march', true);
  await go(page, '/collection');
  await page.waitForTimeout(2500);
  await shot(page, '33-collection-three-earned', true);
  await go(page, '/collection/3');
  await page.waitForTimeout(2500);
  await shot(page, '34-collection-shofar');
  await page.context().close();
}

// 8. April: the cross in John, the alabaster jar, and John 3 in the reader.
{
  const state = {
    ...base,
    reviews: {
      '2027-01': { best: 96, tier: 'gold', takenOn: '2027-01-30', attempts: 1 },
      '2027-02': { best: 88, tier: 'silver', takenOn: '2027-02-27', attempts: 2 },
      '2027-03': { best: 71, tier: 'bronze', takenOn: '2027-03-30', attempts: 1 },
      '2027-04': { best: 100, tier: 'gold', takenOn: '2027-04-29', attempts: 1 },
    },
    settings: settings({ dateOverride: '2027-04-10' }),
  };
  const page = await newPage({ state });
  await go(page, '/');
  await shot(page, '35-today-april', true);
  await go(page, '/session/2027-04-10');
  await shot(page, '36-session-april', true);
  await go(page, '/collection');
  await page.waitForTimeout(2500);
  await shot(page, '37-collection-four-earned', true);
  await go(page, '/collection/4');
  await page.waitForTimeout(2500);
  await shot(page, '38-collection-alabaster');
  await go(page, '/read/JHN/3');
  await shot(page, '39-reader-john-3');
  await page.context().close();
}

// 9. May: David and Goliath, David's harp, and 1 Samuel 17 in the reader.
{
  const state = {
    ...base,
    reviews: {
      '2027-01': { best: 96, tier: 'gold', takenOn: '2027-01-30', attempts: 1 },
      '2027-02': { best: 88, tier: 'silver', takenOn: '2027-02-27', attempts: 2 },
      '2027-03': { best: 71, tier: 'bronze', takenOn: '2027-03-30', attempts: 1 },
      '2027-04': { best: 100, tier: 'gold', takenOn: '2027-04-29', attempts: 1 },
      '2027-05': { best: 90, tier: 'gold', takenOn: '2027-05-30', attempts: 1 },
    },
    settings: settings({ dateOverride: '2027-05-06' }),
  };
  const page = await newPage({ state });
  await go(page, '/');
  await shot(page, '40-today-may', true);
  await go(page, '/session/2027-05-06');
  await shot(page, '41-session-may', true);
  await go(page, '/collection');
  await page.waitForTimeout(2500);
  await shot(page, '42-collection-five-earned', true);
  await go(page, '/collection/5');
  await page.waitForTimeout(2500);
  await shot(page, '43-collection-harp');
  await go(page, '/read/1SA/17');
  await shot(page, '44-reader-1-samuel-17');
  await page.context().close();
}

// 10. June: a Tobit day for Catholic and Protestant readers, the royal crown, and Tobit 12 in the reader.
{
  const reviews = {
    '2027-01': { best: 96, tier: 'gold', takenOn: '2027-01-30', attempts: 1 },
    '2027-02': { best: 88, tier: 'silver', takenOn: '2027-02-27', attempts: 2 },
    '2027-03': { best: 71, tier: 'bronze', takenOn: '2027-03-30', attempts: 1 },
    '2027-04': { best: 100, tier: 'gold', takenOn: '2027-04-29', attempts: 1 },
    '2027-05': { best: 90, tier: 'gold', takenOn: '2027-05-30', attempts: 1 },
    '2027-06': { best: 93, tier: 'gold', takenOn: '2027-06-29', attempts: 1 },
  };
  const page = await newPage({ state: { ...base, reviews, settings: settings({ dateOverride: '2027-06-08' }) } });
  await go(page, '/');
  await shot(page, '45-today-june-catholic', true);
  await go(page, '/session/2027-06-08');
  await shot(page, '46-session-june-catholic', true);
  await go(page, '/collection');
  await page.waitForTimeout(2500);
  await shot(page, '48-collection-six-earned', true);
  await go(page, '/collection/6');
  await page.waitForTimeout(2500);
  await shot(page, '49-collection-crown');
  await go(page, '/read/TOB/12');
  await shot(page, '50-reader-tobit-12');
  await page.context().close();

  const protestant = await newPage({ state: { ...base, reviews, settings: settings({ canon: 'protestant', dateOverride: '2027-06-08' }) } });
  await go(protestant, '/session/2027-06-08');
  await shot(protestant, '47-session-june-protestant', true);
  await protestant.context().close();
}

// 11. July: a 2 Maccabees day for Catholic and Protestant readers, the scroll, and Greek Esther in the reader.
{
  const reviews = {
    '2027-01': { best: 96, tier: 'gold', takenOn: '2027-01-30', attempts: 1 },
    '2027-02': { best: 88, tier: 'silver', takenOn: '2027-02-27', attempts: 2 },
    '2027-03': { best: 71, tier: 'bronze', takenOn: '2027-03-30', attempts: 1 },
    '2027-04': { best: 100, tier: 'gold', takenOn: '2027-04-29', attempts: 1 },
    '2027-05': { best: 90, tier: 'gold', takenOn: '2027-05-30', attempts: 1 },
    '2027-06': { best: 93, tier: 'gold', takenOn: '2027-06-29', attempts: 1 },
    '2027-07': { best: 86, tier: 'silver', takenOn: '2027-07-30', attempts: 1 },
  };
  const page = await newPage({ state: { ...base, reviews, settings: settings({ dateOverride: '2027-07-28' }) } });
  await go(page, '/');
  await shot(page, '51-today-july-catholic', true);
  await go(page, '/session/2027-07-28');
  await shot(page, '52-session-july-catholic', true);
  await go(page, '/collection');
  await page.waitForTimeout(2500);
  await shot(page, '54-collection-seven-earned', true);
  await go(page, '/collection/7');
  await page.waitForTimeout(2500);
  await shot(page, '55-collection-scroll');
  await go(page, '/read/EST/4');
  await shot(page, '56-reader-greek-esther-4');
  await page.context().close();

  const protestant = await newPage({ state: { ...base, reviews, settings: settings({ canon: 'protestant', dateOverride: '2027-07-28' }) } });
  await go(protestant, '/session/2027-07-28');
  await shot(protestant, '53-session-july-protestant', true);
  await protestant.context().close();
}

// 12. August: a Wisdom day for Catholic and Protestant readers, the censer, and Wisdom in the reader.
{
  const reviews = {
    '2027-01': { best: 96, tier: 'gold', takenOn: '2027-01-30', attempts: 1 },
    '2027-02': { best: 88, tier: 'silver', takenOn: '2027-02-27', attempts: 2 },
    '2027-03': { best: 71, tier: 'bronze', takenOn: '2027-03-30', attempts: 1 },
    '2027-04': { best: 100, tier: 'gold', takenOn: '2027-04-29', attempts: 1 },
    '2027-05': { best: 90, tier: 'gold', takenOn: '2027-05-30', attempts: 1 },
    '2027-06': { best: 93, tier: 'gold', takenOn: '2027-06-29', attempts: 1 },
    '2027-07': { best: 86, tier: 'silver', takenOn: '2027-07-30', attempts: 1 },
    '2027-08': { best: 94, tier: 'gold', takenOn: '2027-08-28', attempts: 1 },
  };
  const page = await newPage({ state: { ...base, reviews, settings: settings({ dateOverride: '2027-08-29' }) } });
  await go(page, '/');
  await shot(page, '57-today-august-catholic', true);
  await go(page, '/session/2027-08-29');
  await shot(page, '58-session-august-catholic', true);
  await go(page, '/collection');
  await page.waitForTimeout(2500);
  await shot(page, '60-collection-eight-earned', true);
  await go(page, '/collection/8');
  await page.waitForTimeout(2500);
  await shot(page, '61-collection-censer');
  await go(page, '/read/WIS/7');
  await shot(page, '62-reader-wisdom-7');
  await page.context().close();

  const protestant = await newPage({ state: { ...base, reviews, settings: settings({ canon: 'protestant', dateOverride: '2027-08-29' }) } });
  await go(protestant, '/session/2027-08-29');
  await shot(protestant, '59-session-august-protestant', true);
  await protestant.context().close();
}

// 13. September: a Revelation day for Catholic and Protestant readers, the anchor, and Revelation 21 in the reader.
{
  const reviews = {
    '2027-01': { best: 96, tier: 'gold', takenOn: '2027-01-30', attempts: 1 },
    '2027-02': { best: 88, tier: 'silver', takenOn: '2027-02-27', attempts: 2 },
    '2027-03': { best: 71, tier: 'bronze', takenOn: '2027-03-30', attempts: 1 },
    '2027-04': { best: 100, tier: 'gold', takenOn: '2027-04-29', attempts: 1 },
    '2027-05': { best: 90, tier: 'gold', takenOn: '2027-05-30', attempts: 1 },
    '2027-06': { best: 93, tier: 'gold', takenOn: '2027-06-29', attempts: 1 },
    '2027-07': { best: 86, tier: 'silver', takenOn: '2027-07-30', attempts: 1 },
    '2027-08': { best: 94, tier: 'gold', takenOn: '2027-08-28', attempts: 1 },
    '2027-09': { best: 97, tier: 'gold', takenOn: '2027-09-28', attempts: 1 },
  };
  const page = await newPage({ state: { ...base, reviews, settings: settings({ dateOverride: '2027-09-29' }) } });
  await go(page, '/');
  await shot(page, '63-today-september', true);
  await go(page, '/session/2027-09-29');
  await shot(page, '64-session-september-catholic', true);
  await go(page, '/collection');
  await page.waitForTimeout(2500);
  await shot(page, '66-collection-nine-earned', true);
  await go(page, '/collection/9');
  await page.waitForTimeout(2500);
  await shot(page, '67-collection-anchor');
  await go(page, '/read/REV/21');
  await shot(page, '68-reader-revelation-21');
  await page.context().close();

  const protestant = await newPage({ state: { ...base, reviews, settings: settings({ canon: 'protestant', dateOverride: '2027-09-29' }) } });
  await go(protestant, '/session/2027-09-29');
  await shot(protestant, '65-session-september-protestant', true);
  await protestant.context().close();
}

// 14. October: an Isaiah day with Sirach for Catholic readers and without it for Protestants, the potter's
// vessel, and Jeremiah 18 in the reader.
{
  const reviews = {
    '2027-01': { best: 96, tier: 'gold', takenOn: '2027-01-30', attempts: 1 },
    '2027-02': { best: 88, tier: 'silver', takenOn: '2027-02-27', attempts: 2 },
    '2027-03': { best: 71, tier: 'bronze', takenOn: '2027-03-30', attempts: 1 },
    '2027-04': { best: 100, tier: 'gold', takenOn: '2027-04-29', attempts: 1 },
    '2027-05': { best: 90, tier: 'gold', takenOn: '2027-05-30', attempts: 1 },
    '2027-06': { best: 93, tier: 'gold', takenOn: '2027-06-29', attempts: 1 },
    '2027-07': { best: 86, tier: 'silver', takenOn: '2027-07-30', attempts: 1 },
    '2027-08': { best: 94, tier: 'gold', takenOn: '2027-08-28', attempts: 1 },
    '2027-09': { best: 97, tier: 'gold', takenOn: '2027-09-28', attempts: 1 },
    '2027-10': { best: 92, tier: 'gold', takenOn: '2027-10-30', attempts: 1 },
  };
  const page = await newPage({ state: { ...base, reviews, settings: settings({ dateOverride: '2027-10-15' }) } });
  await go(page, '/');
  await shot(page, '69-today-october', true);
  await go(page, '/session/2027-10-15');
  await shot(page, '70-session-october-catholic', true);
  await go(page, '/collection');
  await page.waitForTimeout(2500);
  await shot(page, '72-collection-ten-earned', true);
  await go(page, '/collection/10');
  await page.waitForTimeout(2500);
  await shot(page, '73-collection-vessel');
  await go(page, '/read/JER/18');
  await shot(page, '74-reader-jeremiah-18');
  await page.context().close();

  const protestant = await newPage({ state: { ...base, reviews, settings: settings({ canon: 'protestant', dateOverride: '2027-10-15' }) } });
  await go(protestant, '/session/2027-10-15');
  await shot(protestant, '71-session-october-protestant', true);
  await protestant.context().close();
}

// 15. November: a Daniel day, where Catholic readers also read the song of the three young men in the furnace and
// Protestants do not, the plumb line, and Amos 7 in the reader.
{
  const reviews = {
    '2027-01': { best: 96, tier: 'gold', takenOn: '2027-01-30', attempts: 1 },
    '2027-02': { best: 88, tier: 'silver', takenOn: '2027-02-27', attempts: 2 },
    '2027-03': { best: 71, tier: 'bronze', takenOn: '2027-03-30', attempts: 1 },
    '2027-04': { best: 100, tier: 'gold', takenOn: '2027-04-29', attempts: 1 },
    '2027-05': { best: 90, tier: 'gold', takenOn: '2027-05-30', attempts: 1 },
    '2027-06': { best: 93, tier: 'gold', takenOn: '2027-06-29', attempts: 1 },
    '2027-07': { best: 86, tier: 'silver', takenOn: '2027-07-30', attempts: 1 },
    '2027-08': { best: 94, tier: 'gold', takenOn: '2027-08-28', attempts: 1 },
    '2027-09': { best: 97, tier: 'gold', takenOn: '2027-09-28', attempts: 1 },
    '2027-10': { best: 92, tier: 'gold', takenOn: '2027-10-30', attempts: 1 },
    '2027-11': { best: 89, tier: 'silver', takenOn: '2027-11-29', attempts: 1 },
  };
  const page = await newPage({ state: { ...base, reviews, settings: settings({ dateOverride: '2027-11-15' }) } });
  await go(page, '/');
  await shot(page, '75-today-november', true);
  await go(page, '/session/2027-11-15');
  await shot(page, '76-session-november-catholic', true);
  await go(page, '/collection');
  await page.waitForTimeout(2500);
  await shot(page, '78-collection-eleven-earned', true);
  await go(page, '/collection/11');
  await page.waitForTimeout(2500);
  await shot(page, '79-collection-plumbline');
  await go(page, '/read/AMO/7');
  await shot(page, '80-reader-amos-7');
  await page.context().close();

  const protestant = await newPage({ state: { ...base, reviews, settings: settings({ canon: 'protestant', dateOverride: '2027-11-15' }) } });
  await go(protestant, '/session/2027-11-15');
  await shot(protestant, '77-session-november-protestant', true);
  await protestant.context().close();
}

// 16. December: Christmas Day on Luke 2, the last day of the year for a Protestant reader, a full shelf of twelve
// artifacts with the gifts of the Magi, and Luke 2 in the reader.
{
  const reviews = {
    '2027-01': { best: 96, tier: 'gold', takenOn: '2027-01-30', attempts: 1 },
    '2027-02': { best: 88, tier: 'silver', takenOn: '2027-02-27', attempts: 2 },
    '2027-03': { best: 71, tier: 'bronze', takenOn: '2027-03-30', attempts: 1 },
    '2027-04': { best: 100, tier: 'gold', takenOn: '2027-04-29', attempts: 1 },
    '2027-05': { best: 90, tier: 'gold', takenOn: '2027-05-30', attempts: 1 },
    '2027-06': { best: 93, tier: 'gold', takenOn: '2027-06-29', attempts: 1 },
    '2027-07': { best: 86, tier: 'silver', takenOn: '2027-07-30', attempts: 1 },
    '2027-08': { best: 94, tier: 'gold', takenOn: '2027-08-28', attempts: 1 },
    '2027-09': { best: 97, tier: 'gold', takenOn: '2027-09-28', attempts: 1 },
    '2027-10': { best: 92, tier: 'gold', takenOn: '2027-10-30', attempts: 1 },
    '2027-11': { best: 89, tier: 'silver', takenOn: '2027-11-29', attempts: 1 },
    '2027-12': { best: 95, tier: 'gold', takenOn: '2027-12-30', attempts: 1 },
  };
  const page = await newPage({ state: { ...base, reviews, settings: settings({ dateOverride: '2027-12-25' }) } });
  await go(page, '/');
  await shot(page, '81-today-christmas', true);
  await go(page, '/session/2027-12-25');
  await shot(page, '82-session-christmas', true);
  await go(page, '/collection');
  await page.waitForTimeout(2500);
  await shot(page, '84-collection-twelve-earned', true);
  await go(page, '/collection/12');
  await page.waitForTimeout(2500);
  await shot(page, '85-collection-magi');
  await go(page, '/read/LUK/2');
  await shot(page, '86-reader-luke-2');
  await page.context().close();

  const protestant = await newPage({ state: { ...base, reviews, settings: settings({ canon: 'protestant', dateOverride: '2027-12-31' }) } });
  await go(protestant, '/session/2027-12-31');
  await shot(protestant, '83-session-last-day-protestant', true);
  await protestant.context().close();
}

await browser.close();
await new Promise((resolve) => server.httpServer.close(resolve));

if (problems.length) {
  console.log(`\n${problems.length} problem(s):`);
  for (const p of [...new Set(problems)]) console.log(' -', p);
  process.exitCode = 1;
} else {
  console.log(`Screenshots saved to ${OUT}/. No console errors.`);
}
