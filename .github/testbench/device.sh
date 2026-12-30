#!/usr/bin/env bash
set -euo pipefail
mkdir -p evidence
if [[ "$RUNNER_OS" = macOS ]]; then
  id=$(xcrun simctl list devices available -j | python3 -c 'import json,sys; print(next(d["udid"] for devices in reversed(list(json.load(sys.stdin)["devices"].values())) for d in devices if d["name"].startswith("iPhone ")))')
  xcrun simctl boot "$id"
  xcrun simctl bootstatus "$id" -b
  tar -xzf "$RUNNER_TEMP/native/app.tgz" -C "$RUNNER_TEMP"
  xcrun simctl install "$id" "$RUNNER_TEMP/Momenta.app"
else
  adb reverse tcp:54321 tcp:54321
  adb install "$RUNNER_TEMP/native/app.apk"
fi
maestro test --format junit --output evidence/results.xml --debug-output evidence .maestro/mobile.yaml
