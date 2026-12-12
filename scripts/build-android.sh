#!/bin/bash
# Build the Android app: the web build (dist/) inside the WebView wrapper in android/.
#
# Needs JDK 17+ and the Android SDK (platform 36, build-tools 36), found through
# ANDROID_HOME or android/local.properties.
#
# Outputs, in build/:
#   scripture-year.apk  an APK to install on a phone for testing
#   scripture-year.aab  the bundle Google Play takes
#
# Signing: with UPLOAD_KEYSTORE, UPLOAD_KEYSTORE_PASSWORD, UPLOAD_KEY_ALIAS and UPLOAD_KEY_PASSWORD set,
# both are signed with the Play upload key. Otherwise they are signed with a local test key,
# android/test-key.jks, made on first run and kept out of git. A build signed with a different key
# cannot update an installed copy, so keep that file.
#
# Usage: scripts/build-android.sh   (SKIP_WEB_BUILD=1 to reuse dist/, SKIP_CHECKS=1 to skip tests and lint)
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT=$PWD
VERSION_CODE=${VERSION_CODE:-$(git rev-list --count HEAD)}
VERSION_NAME=${VERSION_NAME:-"$(node -p "require('./package.json').version")-$(git rev-parse --short HEAD)"}

[ "${SKIP_WEB_BUILD:-}" = 1 ] || npm run build >/dev/null

if [ -z "${UPLOAD_KEYSTORE:-}" ] && [ ! -f android/test-key.jks ]; then
  keytool -genkeypair -keystore android/test-key.jks -storepass scriptureyear -keypass scriptureyear \
    -alias test -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Scripture Year test build" 2>/dev/null
fi

TASKS=(assembleRelease bundleRelease)
[ "${SKIP_CHECKS:-}" = 1 ] || TASKS=(testDebugUnitTest lintRelease "${TASKS[@]}")

(cd android && ./gradlew -q --console=plain "${TASKS[@]}" \
  -PversionCode="$VERSION_CODE" -PversionName="$VERSION_NAME")

mkdir -p build
cp android/app/build/outputs/apk/release/app-release.apk build/scripture-year.apk
cp android/app/build/outputs/bundle/release/app-release.aab build/scripture-year.aab
echo "Built build/scripture-year.apk ($(du -h build/scripture-year.apk | cut -f1))" \
  "and build/scripture-year.aab ($(du -h build/scripture-year.aab | cut -f1)), version $VERSION_NAME ($VERSION_CODE)"
