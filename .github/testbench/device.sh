#!/usr/bin/env bash
set -euo pipefail
mkdir -p evidence
if [[ "$RUNNER_OS" = macOS ]]; then
  id=$(xcrun simctl list devices available -j | python3 .github/testbench/select_apple.py "$DEVICE_PROFILE")
  cat evidence/device.json
  xcrun simctl boot "$id"
  xcrun simctl bootstatus "$id" -b
  xcrun simctl spawn "$id" defaults write com.apple.keyboard.ContinuousPath DidShowContinuousPathIntroduction -bool true
  tar -xzf "$RUNNER_TEMP/native/app.tgz" -C "$RUNNER_TEMP"
  plutil -extract UIDeviceFamily json -o evidence/device-family.json "$RUNNER_TEMP/Momenta.app/Info.plist"
  python3 -c 'import json; assert sorted(json.load(open("evidence/device-family.json"))) == [1, 2], "Expected universal iPhone and iPad app"'
  xcrun simctl install "$id" "$RUNNER_TEMP/Momenta.app"
else
  api_level=$(adb shell getprop ro.build.version.sdk | tr -d '\r')
  test "$api_level" = "$EXPECTED_API"
  case "$DEVICE_PROFILE" in
    tablet-small) adb shell wm size 1280x1920; adb shell wm density 320 ;;
    tablet-large) adb shell wm size 1600x2560; adb shell wm density 320 ;;
    android-24|android-29) adb shell wm size 720x1280; adb shell wm density 320 ;;
  esac
  { echo "API $api_level"; adb shell wm size; adb shell wm density; } | tee evidence/device.txt
  adb reverse tcp:54321 tcp:54321
  timeout 120 adb push "$RUNNER_TEMP/native/app.apk" /data/local/tmp/momenta.apk
  timeout 180 adb shell pm install -r /data/local/tmp/momenta.apk | tee evidence/install.txt
  grep -q Success evidence/install.txt
  adb shell input keyevent KEYCODE_HOME
  sleep 10
fi
python3 .github/testbench/mobile_api.py > evidence/fixture.log 2>&1 &
api=$!
trap 'kill "$api" 2>/dev/null || true' EXIT
curl -fsS --retry 5 --retry-connrefused http://127.0.0.1:54321/auth/v1/health
kill -0 "$api"
capture() {
  kill "$api" 2>/dev/null || true
  if [[ "$RUNNER_OS" = macOS ]]; then
    test -s evidence/confirmed.json || maestro hierarchy > evidence/hierarchy.txt 2>/dev/null || true
    mkdir -p evidence/crashes
    find "$HOME/Library/Logs/DiagnosticReports" -name 'Momenta*.ips' -exec cp {} evidence/crashes/ \; || true
    xcrun simctl spawn "$id" log show --last 10m --style compact --predicate 'process == "Momenta" AND (messageType == error OR messageType == fault)' > evidence/errors.log || true
    xcrun simctl io "$id" screenshot evidence/screen.png || true
  else
    adb logcat -b crash -d > evidence/crash.log || true
    adb exec-out screencap -p > evidence/screen.png || true
  fi
}
trap capture EXIT
tablet=false
case "$DEVICE_PROFILE" in
  ipad|tablet-*) tablet=true ;;
esac
use_back=false
if [[ "$RUNNER_OS" != macOS && "$DEVICE_PROFILE" != android-24 ]]; then
  use_back=true
fi
python3 .github/testbench/journeys.py
maestro check-syntax evidence/flows/*/*.yaml evidence/flows/login.yaml .maestro/*.yaml
failed=0
run_suite() {
  local name="$1" src="$2"
  mkdir -p "evidence/$name"
  maestro test -e USE_BACK="$use_back" -e TABLET="$tablet" --format junit --output "evidence/$name.xml" --test-output-dir "evidence/$name" --debug-output "$RUNNER_TEMP/debug-$name" "$src" || failed=1
}
run_suite guest evidence/flows/guest
run_suite results .maestro/mobile.yaml
run_suite member evidence/flows/member
curl -fsS http://127.0.0.1:54321/events | tee evidence/events.json
curl -fsS http://127.0.0.1:54321/verified | tee evidence/confirmed.json || failed=1
python3 .github/testbench/verify_journeys.py
exit "$failed"
