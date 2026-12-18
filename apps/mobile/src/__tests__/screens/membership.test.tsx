import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import MembershipScreen from "@/app/(app)/membership";
import { t } from "@/lib/i18n";

const mockGetPackages = jest.fn();
const mockLog = jest.fn();
jest.mock("@/lib/purchases", () => ({
  purchasesAvailable: true,
  getPlanPackages: (...a: unknown[]) => mockGetPackages(...a),
  getMembershipStatus: () => Promise.resolve({ creatorUntil: null, supporterUntil: null, paywallOn: true }),
  isActive: () => false,
  trialEligible: () => Promise.resolve({}),
  freeTrial: () => null,
  buy: jest.fn(),
  restore: jest.fn(),
}));
jest.mock("@/lib/report-error", () => ({ logError: (...a: unknown[]) => mockLog(...a), showError: jest.fn() }));
jest.mock("@/providers/auth-provider", () => ({
  useAuth: () => ({ session: { user: { id: "u1" } }, refreshProfile: jest.fn() }),
}));
jest.mock("expo-router", () => ({
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  useFocusEffect: (fn: () => void) => require("react").useEffect(fn, [fn]),
  router: { push: jest.fn(), back: jest.fn() },
  Link: ({ children }: { children: unknown }) => children,
}));
jest.mock("react-native-safe-area-context", () => ({
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  SafeAreaView: require("react-native").View,
}));
jest.mock("@/components/legal-links", () => ({ LegalLinks: () => null }));

it("ürünler yüklenemezse hata kaydedilir ve tekrar denenebilir (App Review 2.1(b))", async () => {
  mockGetPackages.mockRejectedValueOnce(new Error("offerings failed"));
  await render(<MembershipScreen />);
  await waitFor(() => expect(screen.getAllByText(t("membership.notReady")).length).toBeGreaterThan(0));
  expect(mockLog).toHaveBeenCalledWith(expect.any(Error), "membership.packages");
  mockGetPackages.mockResolvedValueOnce({});
  await fireEvent.press(screen.getAllByTestId("membership-retry")[0]);
  await waitFor(() => expect(mockGetPackages).toHaveBeenCalledTimes(2));
});

it("Üretici avantajlarında yapay zekâyla düzenleme yazar", async () => {
  mockGetPackages.mockResolvedValueOnce({});
  await render(<MembershipScreen />);
  expect(await screen.findByText(t("membership.creatorPerk6"), { exact: false })).toBeTruthy();
});
