import { act, fireEvent, render, screen } from "@testing-library/react-native";

import CalendarScreen from "@/app/(app)/calendar";
import { shortDate, upcomingEvents, type CalendarEvent } from "@/lib/calendar";
import { t } from "@/lib/i18n";
import { createSupabaseMock } from "@/test-utils/supabase-mock";

const mockDb = createSupabaseMock();
jest.mock("@/lib/supabase", () => ({
  get supabase() {
    return mockDb.supabase;
  },
}));
jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  return {
    Link: ({ children }: { children: unknown }) => children,
    useFocusEffect: (fn: () => void) => useEffect(fn, [fn]),
  };
});
jest.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ session: { user: { id: "me" } } }) }));
jest.mock("@/components/concert-sheet", () => ({ ConcertSheet: () => null }));
jest.mock("@/components/day-releases", () => ({ DayReleaseList: () => null }));
jest.mock("@/components/poster-image", () => ({ PosterImage: () => null }));
jest.mock("@/components/fallback-cover", () => ({ FallbackCover: () => null }));

const day = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const row = (id: string, date: string, label = "3. bölüm") => ({
  media_id: id,
  media_type: "tv",
  title: `Ad ${id}`,
  poster_url: null,
  status: "in_progress",
  kind: "episode",
  event_date: date,
  label,
});

async function open(rows: unknown[]) {
  mockDb.respond("rpc:my_calendar", { data: rows });
  await render(<CalendarScreen />);
  await act(async () => {});
}

beforeEach(() => mockDb.reset());

it("yaklaşanlar 4 satırla başlar, tarih satırın yanında; düğmeyle gerisi açılır", async () => {
  await open([row("0", day(0)), ...[1, 2, 3, 4, 5, 6].map((n) => row(String(n), day(n)))]);
  expect(screen.getByText(t("calendar.next"))).toBeTruthy();
  expect(screen.getByText("Ad 4")).toBeTruthy();
  expect(screen.queryByText("Ad 5")).toBeNull();
  expect(screen.getByText(shortDate(day(2)).day)).toBeTruthy();
  expect(screen.getByText(t("calendar.tomorrow"))).toBeTruthy();
  await fireEvent.press(screen.getByText(t("calendar.showMore")));
  expect(screen.getByText("Ad 6")).toBeTruthy();
  expect(screen.queryByText(t("calendar.showMore"))).toBeNull();
});

it("tarihi kesinleşmemişler de kısa başlar", async () => {
  await open(["a", "b", "c", "d", "e"].map((x) => row(x, "2027-12-31", "Tahmini: 2027")));
  expect(screen.queryByText("Ad e")).toBeNull();
  await fireEvent.press(screen.getByText(t("calendar.showMore")));
  expect(screen.getByText("Ad e")).toBeTruthy();
});

it("upcomingEvents: içerik başına ilk olay, tarih sırasıyla, sınırlı", () => {
  const e = (mediaId: string, date: string, approximate = false) => ({ mediaId, date, approximate }) as CalendarEvent;
  const list = [
    e("b", "2027-01-05"),
    e("a", "2027-01-02"),
    e("a", "2027-01-09"),
    e("c", "2026-12-26"),
    e("d", "2027-01-03", true),
  ];
  expect(upcomingEvents(list, "2026-12-26").map((x) => [x.mediaId, x.date])).toEqual([
    ["a", "2027-01-02"],
    ["b", "2027-01-05"],
  ]);
  expect(upcomingEvents(list, "2026-12-26", 1)).toHaveLength(1);
});

it("shortDate: gün ve ay hep yazar; yarın, hafta günü, uzaksa yıl", () => {
  const now = new Date(2026, 11, 26, 23, 30);
  expect(shortDate("2026-12-27", now)).toEqual({ day: "27 Ara", sub: "Yarın" });
  expect(shortDate("2027-01-01", now)).toEqual({ day: "1 Oca", sub: "Cuma" });
  expect(shortDate("2027-11-05", now)).toEqual({ day: "5 Kas", sub: "2027" });
});
