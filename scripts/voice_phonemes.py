"""Phonemes for the app's voice, worked out with espeak-ng at build time (called by build-voice.mjs).

Uses exactly the settings Kitten TTS uses: American English, punctuation kept, stress marked, and the
phonemes split into words and punctuation marks joined by spaces.

    python3 -I scripts/voice_phonemes.py input.json output.json

Needs: pip install phonemizer-fork espeakng-loader
"""
import collections
import json
import os
import re
import sys

import espeakng_loader

# Set through the environment so the worker processes find espeak-ng too.
os.environ['PHONEMIZER_ESPEAK_LIBRARY'] = espeakng_loader.get_library_path()
os.environ['ESPEAK_DATA_PATH'] = espeakng_loader.get_data_path()
from phonemizer.backend.espeak.wrapper import EspeakWrapper  # noqa: E402

EspeakWrapper.set_data_path(espeakng_loader.get_data_path())
from phonemizer.backend import EspeakBackend  # noqa: E402

backend = EspeakBackend('en-us', preserve_punctuation=True, with_stress=True, language_switch='remove-flags')


def tokenize(phonemes):
    """Kitten's basic_english_tokenize, then joined with spaces as Kitten does."""
    return ' '.join(re.findall(r'\w+|[^\w\s]', phonemes))


def phonemize(texts):
    return [tokenize(p) for p in backend.phonemize(texts, strip=True, njobs=4)]


src = json.load(open(sys.argv[1], encoding='utf-8'))
out = {'books': {}, 'lexicon': {}}
in_context = collections.defaultdict(collections.Counter)
WORD = re.compile(r"[a-z]+(?:'[a-z]+)*")

for book, chunks in src['books'].items():
    keys = list(chunks)
    texts = [chunks[k] for k in keys]
    phones = phonemize(texts)
    out['books'][book] = dict(zip(keys, phones))
    # Where espeak kept one word of phonemes per word of text, note how each word sounded in its sentence.
    for text, ph in zip(texts, phones):
        if re.search(r'\d', text):
            continue
        tw = WORD.findall(text)
        pw = [w for w in ph.split(' ') if re.match(r'\w', w)]
        if len(tw) == len(pw):
            for t, p in zip(tw, pw):
                in_context[t][p] += 1
    print(f'  {book}: {len(keys)} chunks', flush=True)

words = src['words']
alone = phonemize(words)
for word, ph in zip(words, alone):
    seen = in_context.get(word)
    if seen:
        best, n = seen.most_common(1)[0]
        # The usual sound in a sentence (often unstressed for small words), when there is a clear usual one.
        if n >= 3 and n * 2 > sum(seen.values()) and ' ' not in best:
            ph = best
    if ph:
        out['lexicon'][word] = ph

json.dump(out, open(sys.argv[2], 'w', encoding='utf-8'), ensure_ascii=False)
