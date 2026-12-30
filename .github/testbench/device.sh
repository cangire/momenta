#!/usr/bin/env bash
set -euo pipefail
mkdir -p evidence
if [[ "$RUNNER_OS" = macOS ]]; then
  id=$(xcrun simctl list devices available -j | python3 .github/testbench/select_apple.py "$DEVICE_PROFILE")
  cat evidence/device.json
  xcrun simctl boot "$id"
  xcrun simctl bootstatus "$id" -b
  tar -xzf "$RUNNER_TEMP/native/app.tgz" -C "$RUNNER_TEMP"
  plutil -extract UIDeviceFamily json -o evidence/device-family.json "$RUNNER_TEMP/Momenta.app/Info.plist"
  python3 -c 'import json; assert sorted(json.load(open("evidence/device-family.json"))) == [1, 2], "Expected universal iPhone and iPad app"'
  xcrun simctl install "$id" "$RUNNER_TEMP/Momenta.app"
else
  api_level=$(adb shell getprop ro.build.version.sdk | tr -d '\r')
  test "$api_level" = "$EXPECTED_API"
  if [[ "$api_level" -lt 30 ]]; then
    adb shell wm size 720x1280
    adb shell wm density 320
  fi
  { echo "API $api_level"; adb shell wm size; adb shell wm density; } | tee evidence/device.txt
  adb reverse tcp:54321 tcp:54321
  adb install "$RUNNER_TEMP/native/app.apk"
fi
python3 .github/testbench/mobile_api.py > evidence/fixture.log 2>&1 &
api=$!
trap 'kill "$api" 2>/dev/null || true' EXIT
curl -fsS --retry 5 --retry-connrefused http://127.0.0.1:54321/auth/v1/health
kill -0 "$api"
capture() {
  kill "$api" 2>/dev/null || true
  if [[ "$RUNNER_OS" = macOS ]]; then
    xcrun simctl io "$id" screenshot evidence/screen.png || true
  else
    adb exec-out screencap -p > evidence/screen.png || true
  fi
}
trap capture EXIT
maestro test -e DEVICE_PROFILE="$DEVICE_PROFILE" --format junit --output evidence/results.xml --debug-output evidence .maestro/mobile.yaml
curl -fsS http://127.0.0.1:54321/verified | tee evidence/confirmed.json
