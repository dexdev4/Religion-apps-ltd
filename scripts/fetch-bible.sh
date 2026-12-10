#!/usr/bin/env bash
# Downloads the public domain World English Bible USFM sources from eBible.org.
#   eng-web-c : World English Bible, Catholic book order (73 books, LORD for the divine name)
#   engwebu   : World English Bible Updated (used for the Protestant Esther and Daniel)
# Then run `npm run bible:build` to regenerate public/bible/*.json.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .bible-src
for id in eng-web-c engwebu; do
  curl -fsSL -o ".bible-src/${id}.zip" "https://ebible.org/Scriptures/${id}_usfm.zip"
  rm -rf ".bible-src/${id}"
  mkdir -p ".bible-src/${id}"
  unzip -oq ".bible-src/${id}.zip" -d ".bible-src/${id}"
done
echo "Downloaded to .bible-src/"
