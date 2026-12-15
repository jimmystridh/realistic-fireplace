#!/usr/bin/env bash
set -euo pipefail
sdk="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-/opt/homebrew/share/android-commandlinetools}}"
tools="$sdk/build-tools/${BUILD_TOOLS:-36.0.0}"
platform="$sdk/platforms/android-35/android.jar"
if [[ -z "${JAVA_HOME:-}" && -d /opt/homebrew/opt/openjdk@21 ]]; then
  export JAVA_HOME=/opt/homebrew/opt/openjdk@21
fi
if [[ -n "${JAVA_HOME:-}" ]]; then export PATH="$JAVA_HOME/bin:$PATH"; fi
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir "$work/assets" "$work/classes"
cp dist/index.html "$work/assets/"
"$tools/aapt2" compile --dir tv/android/res -o "$work/res.zip"
"$tools/aapt2" link -I "$platform" --manifest tv/android/AndroidManifest.xml -A "$work/assets" "$work/res.zip" -o "$work/app.apk"
javac --release 11 -classpath "$platform" -d "$work/classes" tv/android/HearthActivity.java
"$tools/d8" --min-api 26 --lib "$platform" --output "$work" "$work"/classes/app/fireplaces/tv/*.class
(cd "$work" && zip -q app.apk classes.dex)
"$tools/zipalign" -f 4 "$work/app.apk" "$work/aligned.apk"
if [[ ! -f dist/debug.keystore ]]; then
  keytool -genkeypair -keystore dist/debug.keystore -storepass android -keypass android -alias debug -keyalg RSA -validity 3650 -dname "CN=Fireplaces Debug"
fi
"$tools/apksigner" sign --ks dist/debug.keystore --ks-pass pass:android --out dist/fireplaces-debug.apk "$work/aligned.apk"
"$tools/apksigner" verify --verbose dist/fireplaces-debug.apk
