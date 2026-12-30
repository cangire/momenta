#!/usr/bin/env bash
set -euo pipefail
test "$GITHUB_ACTIONS" = true
mkdir -p "$RUNNER_TEMP/native"
cp .github/testbench/app.config.js apps/mobile/app.config.js
cd apps/mobile
pnpm exec expo prebuild --platform "$1" --no-install
case "$1" in
  android)
    cd android
    ./gradlew :app:assembleRelease -PreactNativeArchitectures=x86_64 -Pandroid.enableMinifyInReleaseBuilds=false \
      '-Dorg.gradle.jvmargs=-Xmx4g -XX:MaxMetaspaceSize=1g' --max-workers=3 --no-daemon
    cp app/build/outputs/apk/release/app-release.apk "$RUNNER_TEMP/native/app.apk"
    ;;
  ios)
    cd ios
    pod install
    xcodebuild -workspace Momenta.xcworkspace -scheme Momenta -configuration Release \
      -destination 'generic/platform=iOS Simulator' -sdk iphonesimulator \
      -derivedDataPath "$RUNNER_TEMP/Derived" ARCHS=arm64 CODE_SIGNING_ALLOWED=NO \
      COMPILER_INDEX_STORE_ENABLE=NO -quiet
    tar -C "$RUNNER_TEMP/Derived/Build/Products/Release-iphonesimulator" -czf "$RUNNER_TEMP/native/app.tgz" Momenta.app
    ;;
esac
