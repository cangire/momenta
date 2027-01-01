# Momenta mobile

Pushes to `test/mobile-1.2.0` run `mobile.yaml` across eight phone and tablet profiles. The top-level flow owns the session. Its two subflows expect an authenticated group conversation.

The workflow builds ad hoc signed simulator or debug-key emulator binaries in temporary checkouts with OTA updates disabled. They only use a loopback test API for Supabase requests. Android routes port 54321 with adb reverse. These binaries are for CI only. Do not distribute them or install them on personal devices.

The fixture checks the login, vote, vote change, withdrawal, message, two reactions and deletion in order. It rejects incomplete runs even when the UI is optimistic. The second member and their vote are synthetic. The separate Supabase job exercises real concurrent requests with four disposable accounts. WebSocket delivery, purchases and physical devices are outside this flow.

Open the Maestro job artifacts to see JUnit, failure diagnostics and fixture requests. A successful run includes `confirmed.json`. No production keys or personal accounts are needed.

The device matrix targets Android APIs 24, 29 and 35, iPhone SE (3rd generation) on iOS 18, iPhone 17 and iPad (A16) on OS 26. Android 24 and 29 use a 360 × 640 dp viewport before system insets. Each job records the actual device in its artifact. The SE run does not substitute a recent iPhone. The Apple jobs verify the universal binary targets both device families before installation. The iPad and two Android tablets (640 × 960 dp on API 29 and 800 × 1280 dp on API 35) exercise bottom tabs in portrait and side tabs in landscape before rotating again in chat. Simulators cannot establish physical hardware performance.

## Reviewing runs from another client

Use a GitHub account or a narrowly scoped integration with repository read access and Actions read access. Retrying an existing run needs Actions write access. Keep credentials in the client credential store. A push to the test branch starts a new run. A retry keeps the original commit.

```sh
gh run list -R cangire/momenta -b test/mobile-1.2.0 --workflow testbench-mobile.yml --json databaseId,headSha,status,conclusion
gh run view "$RUN_ID" -R cangire/momenta --json headSha,attempt,conclusion,jobs
gh run download "$RUN_ID" -R cangire/momenta -D "reports/$RUN_ID"
# With authorization, retry failed jobs on the same SHA
gh run rerun "$RUN_ID" -R cangire/momenta --failed
```

Match the intended SHA before reading results. The artifact retention request is 30 days. Each cases-jest-ios, cases-jest-android and cases-multiuser artifact contains cases.json with test names, states, SHA, run ID and attempt. The device artifacts are maestro-android, maestro-android-24, maestro-android-29, maestro-tablet-small, maestro-tablet-large, maestro-ios, maestro-ios-se and maestro-ipad. Check results.xml and confirmed.json together with job and simulator step conclusions. A missing report or skipped step is unverified. Partial retries may include earlier successful jobs from the same run. Build, export and fixture checks appear in the job logs. The separate local Testbench browser, SQL and API suites are outside this workflow.
