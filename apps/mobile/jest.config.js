// Jest (jest-expo). Komut kökten: `pnpm test` / `pnpm test:client`.
// Not: `package.json` içine "test" script'i ekleme — EAS fingerprint `scripts` alanını sayar, OTA'yı engeller.
module.exports = {
  preset: "jest-expo",
  testMatch: ["<rootDir>/src/**/*.test.ts?(x)"],
  setupFiles: ["<rootDir>/jest.setup.ts"],
};
