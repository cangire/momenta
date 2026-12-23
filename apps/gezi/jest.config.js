// Jest (jest-expo). Komut kökten: `pnpm test:client`.
module.exports = {
  preset: "jest-expo",
  testMatch: ["<rootDir>/src/**/*.test.ts?(x)"],
  setupFiles: ["<rootDir>/jest.setup.ts"],
};
