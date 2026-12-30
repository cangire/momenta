import { Platform } from "react-native";
import Purchases from "react-native-purchases";

import { createSupabaseMock } from "@/test-utils/supabase-mock";

const mockDb = createSupabaseMock();
jest.mock("@/lib/supabase", () => ({
  get supabase() {
    return mockDb.supabase;
  },
}));
jest.mock("react-native-purchases", () => ({
  __esModule: true,
  default: {
    configure: jest.fn(),
    logIn: jest.fn(() => Promise.resolve()),
    setLogHandler: jest.fn(),
    getOfferings: jest.fn(),
    purchasePackage: jest.fn(),
    purchaseStoreProduct: jest.fn(),
    restorePurchases: jest.fn(),
    getProducts: jest.fn(),
    checkTrialOrIntroductoryPriceEligibility: jest.fn(),
    LOG_LEVEL: { ERROR: "ERROR", WARN: "WARN" },
    INTRO_ELIGIBILITY_STATUS: { INTRO_ELIGIBILITY_STATUS_INELIGIBLE: 1 },
    PRODUCT_CATEGORY: { NON_SUBSCRIPTION: "NON_SUBSCRIPTION" },
  },
}));

// Anahtar modül yüklenirken okunur: testte sahte anahtarla yükle.
process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY = "test_key";
process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY = "test_android";
// eslint-disable-next-line @typescript-eslint/no-require-imports
const purchases = require("@/lib/purchases") as typeof import("@/lib/purchases");
const P = Purchases as jest.Mocked<typeof Purchases>;

beforeEach(() => {
  mockDb.reset();
  jest.clearAllMocks();
});

it("RevenueCat kullanıcı kimliği Supabase kimliğidir; ilk kez configure, sonra logIn", async () => {
  P.restorePurchases.mockResolvedValue({} as never);
  await purchases.restore("u1");
  expect(P.configure).toHaveBeenCalledWith({ apiKey: Platform.OS === "android" ? "test_android" : "test_key", appUserID: "u1" });
  await purchases.restore("u1");
  expect(P.logIn).not.toHaveBeenCalled();
  await purchases.restore("u2");
  expect(P.logIn).toHaveBeenCalledWith("u2");
});

describe("buy", () => {
  it("vazgeçme false, diğer hatalar fırlatılır", async () => {
    P.purchasePackage.mockRejectedValueOnce({ userCancelled: true });
    expect(await purchases.buy("u1", {} as never)).toBe(false);
    P.purchasePackage.mockRejectedValueOnce(new Error("mağaza"));
    await expect(purchases.buy("u1", {} as never)).rejects.toThrow("mağaza");
    P.purchasePackage.mockResolvedValueOnce({} as never);
    expect(await purchases.buy("u1", {} as never)).toBe(true);
  });
});

it("satış kapalıysa ya da ayar okunamıyorsa ödeme başlamaz", async () => {
  mockDb.respond("from:app_config", { data: { value: false } });
  await expect(purchases.buy("u1", {} as never)).rejects.toThrow();
  mockDb.respond("from:app_config", { data: { value: false } });
  await expect(purchases.buyPromo("u1", {} as never)).rejects.toThrow();
  mockDb.respond("from:app_config", { data: null, error: { message: "ağ" } });
  await expect(purchases.buy("u1", {} as never)).rejects.toThrow();
  expect(P.purchasePackage).not.toHaveBeenCalled();
  expect(P.purchaseStoreProduct).not.toHaveBeenCalled();
});

it("freeTrial yalnızca ücretsiz tanıtım fiyatında süre döner", () => {
  const pkg = (introPrice: unknown) => ({ product: { introPrice } }) as never;
  expect(purchases.freeTrial(pkg({ price: 0, periodUnit: "WEEK", periodNumberOfUnits: 1, cycles: 1 }))).toBe("1 hafta");
  expect(purchases.freeTrial(pkg({ price: 0, periodUnit: "DAY", periodNumberOfUnits: 3, cycles: 0 }))).toBe("3 gün");
  expect(purchases.freeTrial(pkg({ price: 9.99, periodUnit: "MONTH", periodNumberOfUnits: 1, cycles: 1 }))).toBeNull();
  expect(purchases.freeTrial(undefined)).toBeNull();
});

it("trialEligible: uygun olmayan false, hata olursa hepsi true", async () => {
  P.checkTrialOrIntroductoryPriceEligibility.mockResolvedValueOnce({ a: { status: 1 }, b: { status: 2 } } as never);
  expect(await purchases.trialEligible("u1", ["a", "b"])).toEqual({ a: false, b: true });
  P.checkTrialOrIntroductoryPriceEligibility.mockRejectedValueOnce(new Error("x"));
  expect(await purchases.trialEligible("u1", ["a"])).toEqual({ a: true });
});

describe("üyelik durumu", () => {
  it("satın alınan ve hediye sürelerinden geç olanı; ücret kapısı ayarı", async () => {
    mockDb.respond("from:memberships", {
      data: {
        creator_until: "2027-01-01T00:00:00Z",
        creator_comp_until: "2027-06-01T00:00:00Z",
        supporter_until: null,
      },
    });
    mockDb.respond("from:app_config", { data: { value: true } });
    expect(await purchases.getMembershipStatus("u1")).toEqual({
      creatorUntil: "2027-06-01T00:00:00Z",
      supporterUntil: null,
      paywallOn: true,
    });
    expect(mockDb.call("from:memberships").args("eq")).toEqual([["user_id", "u1"]]);
  });

  it("kayıt yoksa her şey kapalı", async () => {
    expect(await purchases.getMembershipStatus("u1")).toEqual({
      creatorUntil: null,
      supporterUntil: null,
      paywallOn: false,
    });
  });

  it("isActive geleceği sayar", () => {
    expect(purchases.isActive(new Date(Date.now() + 60_000).toISOString())).toBe(true);
    expect(purchases.isActive(new Date(Date.now() - 60_000).toISOString())).toBe(false);
    expect(purchases.isActive(null)).toBe(false);
  });
});

it("öne çıkarma ürünleri gün sayısına göre eşlenir", async () => {
  P.getProducts.mockResolvedValueOnce([
    { identifier: "momenta_promo_7d" },
    { identifier: "momenta_promo_30d" },
    { identifier: "baska" },
  ] as never);
  const out = await purchases.getPromoProducts("u1");
  expect(Object.keys(out).sort()).toEqual(["30", "7"]);
  expect(P.getProducts).toHaveBeenCalledWith(
    ["momenta_promo_7d", "momenta_promo_14d", "momenta_promo_30d"],
    "NON_SUBSCRIPTION",
  );
});
