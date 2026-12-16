# Scripture Year

*Working title.* The whole Bible in a year: one section each month, a short daily session, and the verses worth knowing by heart. Everyone reads the same month together, and the plan repeats every year.

## What's in it

- **Daily session (about 10 minutes):** a summary of the day's chapters, one key passage to read in full, and a six-question quiz. Every answer comes with an explanation and a link to the verse.
- **Calendar:** every day of the year in one place (the calendar button on Today): pick a month and day, search by date ("March 5"), passage ("Romans 8") or subject ("burning bush"), or browse by Bible book. Days that aren't open yet, or have closed, can be gone through as practice, which records nothing.
- **Read aloud:** listen to any chapter, the day's chapters, the key passage or a memory verse, read verse by verse with the verse highlighted as it goes. Pause and resume, step back or on a verse, choose a speed (0.75× to 1.5×), start from any verse, and carry on into the next chapter. It reads in the app's own natural-sounding voice (eight to choose from in Settings), which runs on the phone itself with no internet connection; the phone's text-to-speech voice is there as an alternative, and takes over if the app's voice can't run.
- **Spaced review:** questions you miss come back the next day, and ones you get right return after longer and longer gaps.
- **Memory verses:** 3–6 key verses a month, learned by typing the first letter of each word as more of the verse is hidden, then reviewed on a schedule.
- **Month review:** 15 questions from the whole month. Pass it to unveil that month's artifact in your **collection**, a cabinet of 3D pieces you can turn and inspect. Your score sets the plinth: bronze, silver or gold.
- **Full Bible reader**, with Catholic (73 books) or Protestant (66 books) canon chosen at the start.
- Streaks (one missed day a month won't break one), a calendar, and progress for the year.
- Works offline and installs as an app (PWA). There are no accounts: progress stays on the device, with backup and restore in Settings.

**All twelve months are written:** January (Genesis and Exodus), February (Leviticus and Numbers), March (Deuteronomy to Ruth), April (John, Acts and Romans), May (1 Samuel to 1 Kings), June (2 Kings to 2 Chronicles, with Tobit and Judith), July (Ezra to Job and Psalms 1–41, with 1 and 2 Maccabees), August (Psalms 42–150 and Proverbs, with Wisdom), September (1 Corinthians to Revelation), October (Ecclesiastes to Jeremiah, with Sirach), November (Lamentations to Malachi, with Baruch) and December (Matthew, Mark and Luke, with Luke's birth stories on Christmas Eve and Christmas Day). That is 365 days, 2,265 questions (2,125 for Protestant readers), 66 memory verses, and twelve artifacts: the Tablets of the Law, the Golden Lampstand, the Ram's-Horn Trumpet, the Alabaster Jar, David's Harp, the Royal Crown, the Scroll of the Law, the Incense Censer, the Anchor of Hope, the Potter's Vessel, the Plumb Line and the Gifts of the Magi. In a leap year, February 29 is a rest day: there is no reading, it is a chance to catch up, and it never costs a streak.

## The plan

| Month | Reading |
| --- | --- |
| January | Genesis, Exodus |
| February | Leviticus, Numbers |
| March | Deuteronomy, Joshua, Judges, Ruth |
| April | John, Acts, Romans (Easter) |
| May | 1 Samuel to 1 Kings |
| June | 2 Kings, 1–2 Chronicles, Tobit*, Judith* |
| July | Ezra, Nehemiah, Esther, 1–2 Maccabees*, Job, Psalms 1–41 |
| August | Psalms 42–150, Proverbs, Wisdom* |
| September | 1 Corinthians to Revelation |
| October | Ecclesiastes, Song of Songs, Sirach*, Isaiah, Jeremiah |
| November | Lamentations, Baruch*, Ezekiel, Daniel, the twelve minor prophets |
| December | Matthew, Mark, Luke (Advent and Christmas) |

\* Catholic Bibles only. On days with one of these readings, Catholic readers get an extra paragraph and two extra questions about it; the shared summary, key passage and memory verses come from books in both Bibles, and lesson questions stay on ground both traditions share. Catholic readers read Esther and Daniel in their longer Greek form; shared questions on those books quote the Hebrew text both editions share, and on the first and last Daniel days Catholic readers also get a paragraph and two questions on the Greek sections.

## Bible text

The [World English Bible](https://worldenglish.bible/), which is in the public domain: the Catholic edition (`eng-web-c`) and the Updated edition (`engwebu`), from eBible.org. To rebuild the JSON in `public/bible/`:

```sh
npm run bible:fetch   # downloads the USFM files into .bible-src/
npm run bible:build   # writes public/bible/*.json and src/data/verseCounts.json
npm run voice:build   # after the text changes: works out how the voice says every sentence (see below)
```

## The app's voice

Reading aloud uses [Kitten TTS](https://github.com/KittenML/KittenTTS) nano 0.8, a small neural voice model (Apache License 2.0), run on the device by [ONNX Runtime Web](https://onnxruntime.ai/) in a Web Worker. Nothing is sent anywhere. It adds about 21 MB to the app: the model with its weights stored as 8-bit numbers (`public/voice/kitten-nano.onnx`, 15 MB), the runtime's WebAssembly (15 MB, 4 MB compressed), the voices (1.6 MB) and the pronunciations (8 MB, 2 MB compressed).

The model reads phonemes, not spelling. Rather than ship a pronouncing program, `npm run voice:build` works out the phonemes for every sentence of the Bible text with [espeak-ng](https://github.com/espeak-ng/espeak-ng) and stores them in `public/voice/ph/`, with a word list for any other text. espeak-ng runs only at build time (it needs Python 3 with `pip install phonemizer-fork espeakng-loader`) and is not part of the app. A test fails if the text and the stored pronunciations drift apart. `scripts/voice_model.py` made the 8-bit model and voice tables from the sherpa-onnx package of the model.

The voice reads one sentence at a time, keeping about 20 seconds ready ahead. It starts on one processor core and adds a second or third worker if the phone can't keep well ahead, where the phone has the memory (each takes about 250 MB). Because it plays inside the app, it pauses when the app is hidden and keeps the screen on while it reads; the phone's voice can read with the screen off.

## Development

```sh
npm install
npm run dev        # http://localhost:5173
npm test           # content checks (every reference, quote and question) and logic tests
npm run build      # typecheck and production build in dist/
npm run smoke      # after a build: walks through the app in Chromium and saves screenshots/
```

Add `?date=2027-01-15` to the URL (or use Settings → Preview) to pretend it's another day.

Built with React, TypeScript, Vite, Zustand and three.js (React Three Fiber). The 3D pieces and their textures are generated in code, so nothing is downloaded at run time.

### Android app

`android/` is a small native app around the web build: a full-screen WebView that serves `dist/` from inside the app (no service worker, works offline), edge to edge, with the system back gesture. It targets Android 16 (API 36), as Google Play requires for new apps. A few things a WebView can't do on its own go through a small bridge (`window.ScriptureYearApp`, typed in `src/lib/native.ts`): opt-in daily reminders scheduled natively, reading aloud with the phone's text-to-speech, keeping the screen on while the app's voice reads, the system share sheet, and saving and opening backup files.

```sh
scripts/build-android.sh   # web build, Android unit tests and lint, then build/scripture-year.apk and .aab
```

It needs JDK 17 or later and the Android SDK (platform 36, build-tools 36) through `ANDROID_HOME` or `android/local.properties`. Without upload-key settings it signs with a local test key, `android/test-key.jks`, made on first run and kept out of git. For Play, set `UPLOAD_KEYSTORE`, `UPLOAD_KEYSTORE_PASSWORD`, `UPLOAD_KEY_ALIAS` and `UPLOAD_KEY_PASSWORD`, and upload `build/scripture-year.aab`. The version code is the commit count.

Reminder rules (`android/app/src/main/java/.../ReminderPlan.java`, with unit tests): at most one notification a day at the reader's time, none on days already read or on rest days, nothing between 9:30 PM and 7 AM unless that is the time they chose, a gentler catch-up message after 2 missed days, weekly after 7, and none after 30 until they read again.

### Privacy policy and licenses

`PRIVACY.md` is the privacy policy, shown in the app under Settings → Privacy policy. Google Play also needs it at a public web address. Fill in the developer name and contact email (marked in brackets) before release. The build writes `licenses.txt` from the packages actually bundled, plus the Android libraries in `scripts/notices/`; it appears under Settings → Open-source licenses. A bundled package without a license file stops the build until its license is added to `scripts/notices/`.

### Layout

- `src/content/`: the reading plan, each month's days, questions and memory verses (`january.ts` to `december.ts`, written with the builders in `helpers.ts`), and the artifacts
- `src/lib/`: dates, Bible text access, spaced repetition, memory practice, streaks, plan rules and the store
- `src/screens/`, `src/components/`: the interface
- `src/three/`: the collection cabinet and artifact models
- `scripts/`: Bible conversion, the smoke test and the Android build
- `android/`: the Android app (Gradle project)
