import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { BookProgress } from "@/components/book-progress";
import { t } from "@/lib/i18n";
import { saveLibraryEntry } from "@/lib/library";
import { createSupabaseMock } from "@/test-utils/supabase-mock";

const mockDb = createSupabaseMock();
jest.mock("@/lib/supabase", () => ({
  get supabase() {
    return mockDb.supabase;
  },
}));
jest.mock("@/lib/library", () => ({ saveLibraryEntry: jest.fn(() => Promise.resolve()) }));
jest.mock("@/lib/haptics", () => ({ tap: jest.fn() }));
jest.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ session: { user: { id: "u" } } }) }));
jest.mock("@expo/vector-icons/Ionicons", () => () => null);

const row = (status: string, progress_episode: number | null, page_total: number | null = null) =>
  mockDb.respond("from:user_library", { data: { status, progress_episode, page_total } });
const show = () => render(<BookProgress mediaId="m" pages={380} />);
const type = (label: "page" | "total", v: string) =>
  fireEvent.changeText(screen.getByLabelText(t(`bookProgress.${label}`)), v);
const save = () => fireEvent.press(screen.getByText(t("common.save")));

beforeEach(() => {
  mockDb.reset();
  jest.clearAllMocks();
});

it("okunan kitapta yalnızca sayfa yazılır, durum yeniden kaydedilmez", async () => {
  row("in_progress", 100);
  await show();
  await screen.findByText(t("episodeProgress.percent", { percent: 26 }));
  await type("page", "155");
  await save();
  await screen.findByText(t("episodeProgress.percent", { percent: 41 }));
  expect(saveLibraryEntry).not.toHaveBeenCalled();
  expect(mockDb.call("from:user_library", 1).args("update")).toEqual([
    [{ progress_season: 1, progress_episode: 155, page_total: 380 }],
  ]);
});

it("toplamı aşan sayfa kaydedilmez; baskı düzeltilince olur", async () => {
  row("in_progress", 100);
  await show();
  await screen.findByTestId("book-progress");
  await type("page", "400");
  await save();
  expect(screen.getByText(t("bookProgress.overTotal", { total: 380 }))).toBeTruthy();
  expect(mockDb.count("from:user_library")).toBe(1);
  await type("total", "420");
  await save();
  await waitFor(() => expect(mockDb.count("from:user_library")).toBe(2));
});

it("kütüphanede olmayan kitap okuyorum olur; son sayfada okudum olur ve kart kapanır", async () => {
  mockDb.respond("from:user_library", { data: null });
  await show();
  await screen.findByTestId("book-progress");
  await type("page", "10");
  await save();
  await waitFor(() => expect(saveLibraryEntry).toHaveBeenCalledWith("u", "m", { status: "in_progress", rating: null }));
  await screen.findByText(t("episodeProgress.percent", { percent: 3 }));
  mockDb.respond("from:user_library", { data: { rating: 7 } });
  await type("page", "380");
  await save();
  await waitFor(() => expect(screen.queryByTestId("book-progress")).toBeNull());
  expect(saveLibraryEntry).toHaveBeenLastCalledWith("u", "m", { status: "completed", rating: 7 });
});

it("bitmiş kitapta ya da sunucuda alan yoksa görünmez", async () => {
  row("completed", 380);
  await show();
  expect(screen.queryByTestId("book-progress")).toBeNull();
});
