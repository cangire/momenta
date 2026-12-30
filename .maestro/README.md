# Momenta mobile

Pushes to `test/mobile-1.2.0` run `mobile.yaml` on an iPhone simulator and an Android emulator. The top-level flow owns the session. Its two subflows expect an authenticated group conversation.

The workflow builds unsigned simulator or debug-key emulator binaries in temporary checkouts with OTA updates disabled. They only use a loopback test API for Supabase requests. Android routes port 54321 with adb reverse. These binaries are for CI only. Do not distribute them or install them on personal devices.

The fixture checks the login, vote, vote change, withdrawal, message, two reactions and deletion in order. It rejects incomplete runs even when the UI is optimistic. The second member and their vote are synthetic. The separate Supabase job exercises real concurrent requests with four disposable accounts. WebSocket delivery, purchases and physical devices are outside this flow.

Open the Maestro job artifacts to see JUnit, failure diagnostics and fixture requests. A successful run includes `confirmed.json`. No production keys or personal accounts are needed.

The device matrix targets Android APIs 24, 29 and 35, iPhone SE (3rd generation) on iOS 18, iPhone 17 and iPad (A16) on OS 26. Android 24 and 29 use a 360 × 640 dp viewport before system insets. Each job records the actual device in its artifact. The SE run does not substitute a recent iPhone. The Apple jobs verify the universal binary targets both device families before installation. The iPad and two Android tablets (640 × 960 dp on API 29 and 800 × 1280 dp on API 35) exercise bottom tabs in portrait and side tabs in landscape before rotating again in chat. Simulators cannot establish physical hardware performance.
