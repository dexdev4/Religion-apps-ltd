#!/bin/bash
# Build a test APK: the web build (dist/) wrapped in a small WebView app (android/).
#
# Needs a JDK and these Ubuntu packages (no Android SDK download):
#   apt-get install android-sdk-platform-23 aapt dalvik-exchange zipalign apksigner
# Signs with a local test key, android/test-key.jks, made on first run and kept out of git.
# Keep that file: a later build signed with a different key cannot update an installed copy.
#
# Usage: scripts/build-apk.sh [output.apk]   (SKIP_WEB_BUILD=1 to reuse dist/)
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT=$PWD
ANDROID_JAR=${ANDROID_JAR:-/usr/lib/android-sdk/platforms/android-23/android.jar}
OUT=${1:-$ROOT/build/scripture-year.apk}
B=$ROOT/build/android
KEY=${APK_KEYSTORE:-$ROOT/android/test-key.jks}
PASS=${APK_KEY_PASS:-scriptureyear}
VERSION_CODE=$(git rev-list --count HEAD)
VERSION_NAME="$(node -p "require('./package.json').version")-$(git rev-parse --short HEAD)"

[ "${SKIP_WEB_BUILD:-}" = 1 ] || npm run build >/dev/null

rm -rf "$B"
mkdir -p "$B/gen" "$B/classes" "$B/assets/www" "$B/res/mipmap-xxxhdpi"
cp -r android/res/. "$B/res/"
cp public/icon-192.png "$B/res/mipmap-xxxhdpi/ic_launcher.png"
cp -r dist/. "$B/assets/www/"
# No service worker inside the app: the APK already holds every file.
rm -f "$B/assets/www/sw.js" "$B"/assets/www/workbox-*.js

aapt package -f -M android/AndroidManifest.xml -S "$B/res" -A "$B/assets" -I "$ANDROID_JAR" \
  -J "$B/gen" --version-code "$VERSION_CODE" --version-name "$VERSION_NAME" -F "$B/unaligned.apk"
javac -Xlint:-options --release 8 -classpath "$ANDROID_JAR" -d "$B/classes" \
  $(find android/src "$B/gen" -name '*.java')
dalvik-exchange --dex --min-sdk-version=24 --output="$B/classes.dex" "$B/classes"
(cd "$B" && aapt add -f unaligned.apk classes.dex >/dev/null)
zipalign -f -p 4 "$B/unaligned.apk" "$B/aligned.apk"

if [ ! -f "$KEY" ]; then
  keytool -genkeypair -keystore "$KEY" -storepass "$PASS" -keypass "$PASS" -alias test \
    -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Scripture Year test build" 2>/dev/null
fi
mkdir -p "$(dirname "$OUT")"
apksigner sign --ks "$KEY" --ks-pass "pass:$PASS" --key-pass "pass:$PASS" --out "$OUT" "$B/aligned.apk"
apksigner verify "$OUT"
echo "Built $OUT ($(du -h "$OUT" | cut -f1)), version $VERSION_NAME ($VERSION_CODE)"
