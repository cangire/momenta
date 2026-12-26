import { render, screen, waitFor } from "@testing-library/react-native";

import { CreationPromoPanel } from "@/components/creation-promo";
import { t } from "@/lib/i18n";

let mockOpen = true;
let mockFree = false;
let mockPromo: unknown = null;
const mockProducts = jest.fn((..._a: unknown[]) => Promise.resolve({}));
jest.mock("@/lib/payments", () => ({ usePaymentsOpen: () => mockOpen }));
jest.mock("@/lib/purchases", () => ({
  purchasesAvailable: true,
  getPromoProducts: (...a: unknown[]) => mockProducts(...a),
  buyPromo: jest.fn(),
}));
const mockLoaded = jest.fn();
jest.mock("@/lib/ads", () => ({
  getMyCreationPromo: () => {
    mockLoaded();
    return Promise.resolve(mockPromo);
  },
  getPromoFreeAvailable: () => Promise.resolve(mockFree),
  requestCreationPromo: jest.fn(),
}));
jest.mock("@/lib/report-error", () => ({ logError: jest.fn(), showError: jest.fn() }));
jest.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ session: { user: { id: "u1" } } }) }));
jest.mock("@/components/purchase-info", () => ({ PurchaseInfo: () => null }));
jest.mock("expo-router", () => ({
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  useFocusEffect: (fn: () => void) => require("react").useEffect(fn, [fn]),
  Link: ({ children }: { children: unknown }) => children,
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockOpen = true;
  mockFree = false;
  mockPromo = null;
});

it("satış açıkken öne çıkarma önerilir", async () => {
  await render(<CreationPromoPanel creationId="c1" title="Eser" />);
  expect(await screen.findByText(t("creationPromo.pitch"))).toBeTruthy();
});

it("satış kapalıyken önerilmez ve fiyat sorulmaz", async () => {
  mockOpen = false;
  await render(<CreationPromoPanel creationId="c1" title="Eser" />);
  await waitFor(() => expect(mockLoaded).toHaveBeenCalled());
  expect(screen.queryByText(t("creationPromo.pitch"))).toBeNull();
  expect(mockProducts).not.toHaveBeenCalled();
});

it("satış kapalıyken ücretsiz hak ve ödeme bekleyen tanıtım görünür, ödeme düğmesi çıkmaz", async () => {
  mockOpen = false;
  mockFree = true;
  await render(<CreationPromoPanel creationId="c1" title="Eser" />);
  expect(await screen.findByText(t("creationPromo.pitch"))).toBeTruthy();

  mockFree = false;
  mockPromo = { status: "unpaid", title: "Eser", days: 7, views: 0, clicks: 0 };
  await render(<CreationPromoPanel creationId="c2" title="Eser" />);
  expect(await screen.findByText(t("creationPromo.payUnavailable"))).toBeTruthy();
});
