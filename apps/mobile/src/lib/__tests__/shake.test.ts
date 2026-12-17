import { createShakeDetector, SHAKE_COOLDOWN_MS, shakeAvailable } from "@/lib/shake";

jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
jest.mock("@/lib/usage", () => ({ trackEvent: jest.fn() }));
jest.mock("@/lib/report-error", () => ({ logError: jest.fn() }));

const still = { x: 0, y: 0, z: -1 };
const jolt = { x: 2.2, y: 1.2, z: -0.8 }; // ~2,6 g

describe("createShakeDetector", () => {
  it("telefon dururken ya da tek sarsıntıda tetiklenmez", () => {
    const d = createShakeDetector();
    expect(d(still, 0)).toBe(false);
    expect(d({ x: 1, y: 1, z: -1 }, 100)).toBe(false); // ~1,7 g: yürüme, cebe koyma
    expect(d(jolt, 200)).toBe(false);
  });

  it("kısa sürede iki sarsıntı sallama sayılır", () => {
    const d = createShakeDetector();
    expect(d(jolt, 1000)).toBe(false);
    expect(d(jolt, 1300)).toBe(true);
  });

  it("aralık uzunsa sayılmaz", () => {
    const d = createShakeDetector();
    expect(d(jolt, 0)).toBe(false);
    expect(d(jolt, 2000)).toBe(false);
  });

  it("bir sallamadan sonra bekleme süresi boyunca tekrar sormaz", () => {
    const d = createShakeDetector();
    d(jolt, 0);
    expect(d(jolt, 100)).toBe(true);
    expect(d(jolt, 200)).toBe(false);
    expect(d(jolt, 300)).toBe(false);
    d(jolt, 100 + SHAKE_COOLDOWN_MS);
    expect(d(jolt, 200 + SHAKE_COOLDOWN_MS)).toBe(true);
  });
});

it("sensör yerel modülü varsa açık, yoksa (eski derleme) kapalı", () => {
  expect(typeof shakeAvailable).toBe("boolean");
  jest.isolateModules(() => {
    jest.doMock("expo", () => ({ ...jest.requireActual("expo"), requireOptionalNativeModule: () => null }));
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    expect(require("@/lib/shake").shakeAvailable).toBe(false);
  });
});
