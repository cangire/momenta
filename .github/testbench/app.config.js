// Copied into the disposable CI checkout only. adb reverse exposes the loopback fixture.
const { withAndroidManifest } = require("expo/config-plugins");
module.exports = ({ config }) => withAndroidManifest({
  ...config,
  updates: { enabled: false },
}, mod => {
  mod.modResults.manifest.application[0].$["android:usesCleartextTraffic"] = "true";
  return mod;
});
