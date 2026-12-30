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
python3 .github/testbench/mobile_api.py > evidence/fixture.log 2>&1 &
api=$!
trap 'kill "$api" 2>/dev/null || true' EXIT
curl -fsS --retry 5 --retry-connrefused http://127.0.0.1:54321/auth/v1/health
kill -0 "$api"
maestro test --format junit --output evidence/results.xml --debug-output evidence .maestro/mobile.yaml
curl -fsS http://127.0.0.1:54321/verified | tee evidence/confirmed.json
