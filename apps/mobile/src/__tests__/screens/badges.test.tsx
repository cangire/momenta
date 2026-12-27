import { fireEvent, render, screen } from "@testing-library/react-native";

import BadgesScreen from "@/app/(app)/badges";
import { badgesOf, getFinishesByYear, thisYear, type YearFinish } from "@/lib/badges";
import { t } from "@/lib/i18n";

jest.mock("@/lib/repeat-badges", () => ({
  ...jest.requireActual("@/lib/repeat-badges"),
  getRepeats: jest.fn(() => Promise.resolve([])),
}));
jest.mock("expo-router", () => ({
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  useFocusEffect: (fn: () => void) => require("react").useEffect(fn, [fn]),
}));
jest.mock("react-native-safe-area-context", () => ({
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  SafeAreaView: require("react-native").View,
}));
jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("@/lib/badges", () => ({
  ...jest.requireActual("@/lib/badges"),
  getFinishesByYear: jest.fn(),
  thisYear: () => 2027,
}));
let mockSupporter = false;
const mockSession = { user: { id: "me" } };
jest.mock("@/providers/auth-provider", () => ({
  useAuth: () => ({ session: mockSession, profile: { is_supporter: mockSupporter } }),
}));

const year = thisYear();

it("açılmayan rozetin emojisi gösterilmez, gelecek yılınkiler sır", async () => {
  const finishes = [
    { type: "book", items: 5, year },
    { type: "book", items: 5, year: year - 1 },
  ] as YearFinish[];
  jest.mocked(getFinishesByYear).mockResolvedValue(finishes);
  await render(<BadgesScreen />);
  expect(await screen.findByText(t("badges.next", { year: year + 1 }))).toBeTruthy();
  const all = badgesOf(finishes, year);
  expect(all.filter((b) => screen.queryByText(b.emoji)).map((b) => b.id)).toEqual([`${year}:book:5`]);
  expect(screen.getAllByText("?")).toHaveLength(all.length - 1);
  for (const b of badgesOf([], year + 1)) {
    if (!all.some((x) => x.emoji === b.emoji)) expect(screen.queryByText(b.emoji)).toBeNull();
  }
  // Geçmiş yılda "gelecek yıl" yazısı çıkmaz.
  await fireEvent.press(screen.getByText(String(year - 1)));
  expect(screen.queryByText(t("badges.next", { year: year + 1 }))).toBeNull();
});

it("destekçi rozeti yalnızca destekçide ve bu yılda görünür", async () => {
  const finishes = [{ type: "book", items: 5, year: year - 1 }] as YearFinish[];
  jest.mocked(getFinishesByYear).mockResolvedValue(finishes);
  const other = await render(<BadgesScreen />);
  await screen.findByText(t("badges.next", { year: year + 1 }));
  expect(screen.queryByText("💛")).toBeNull();
  await other.unmount();
  mockSupporter = true;
  await render(<BadgesScreen />);
  expect(await screen.findByText("💛")).toBeTruthy();
  await fireEvent.press(screen.getByText(String(year - 1)));
  expect(screen.queryByText("💛")).toBeNull();
});
