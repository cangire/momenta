import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import SupporterThemeScreen from "@/app/(app)/supporter-theme";
import { t } from "@/lib/i18n";
import { createSupabaseMock } from "@/test-utils/supabase-mock";

const mockDb = createSupabaseMock();
jest.mock("@/lib/supabase", () => ({
  get supabase() {
    return mockDb.supabase;
  },
}));
const mockPush = jest.fn();
jest.mock("expo-router", () => ({ router: { push: (p: string) => mockPush(p) }, useFocusEffect: jest.fn() }));
jest.mock("react-native-safe-area-context", () => ({
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  SafeAreaView: require("react-native").View,
}));
jest.mock("@expo/vector-icons/Ionicons", () => () => null);
jest.mock("@/lib/report-error", () => ({ showError: jest.fn() }));
let mockSupporter = true;
jest.mock("@/providers/auth-provider", () => ({
  useAuth: () => ({ session: { user: { id: "me" } }, profile: { is_supporter: mockSupporter } }),
}));

beforeEach(() => {
  mockDb.reset();
  jest.clearAllMocks();
});

it("destekçi mevsim seçer ve kaydedilir", async () => {
  mockSupporter = true;
  mockDb.respond("from:profiles", { data: { supporter_theme: "auto" } });
  await render(<SupporterThemeScreen />);
  await waitFor(() => expect(screen.getByLabelText(t("supporterTheme.auto"))).toBeChecked());
  await fireEvent.press(screen.getByLabelText(t("supporterTheme.autumn")));
  await waitFor(() => expect(mockDb.count("from:profiles")).toBe(2));
  expect(mockDb.call("from:profiles", 1).args("update")).toEqual([[{ supporter_theme: "autumn" }]]);
  expect(screen.getByLabelText(t("supporterTheme.autumn"))).toBeChecked();
});

it("destekçi olmayan üyelik sayfasına gider, kayıt yapılmaz", async () => {
  mockSupporter = false;
  await render(<SupporterThemeScreen />);
  await fireEvent.press(screen.getByLabelText(t("supporterTheme.winter")));
  expect(mockPush).toHaveBeenCalledWith("/membership");
  expect(mockDb.count("from:profiles")).toBe(0);
});
