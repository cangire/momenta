import { act, fireEvent, render, screen } from "@testing-library/react-native";

import { DayReleaseList } from "@/components/day-releases";
import { dayTitle } from "@/lib/calendar";
import { clearDayReleases, pickReleases, savedRange, type DayRelease } from "@/lib/day-releases";
import { t } from "@/lib/i18n";
import { mediaTypeLabels } from "@/lib/labels";
import { saveLibraryEntry } from "@/lib/library";
import { clearNotSuggested, notSuggest } from "@/lib/not-suggested";
import { showError } from "@/lib/report-error";
import { createSupabaseMock } from "@/test-utils/supabase-mock";

const mockDb = createSupabaseMock();
jest.mock("@/lib/supabase", () => ({
  get supabase() {
    return mockDb.supabase;
  },
}));
jest.mock("expo-router", () => ({ Link: ({ children }: { children: unknown }) => children }));
jest.mock("@/components/poster-image", () => ({ PosterImage: () => null }));
jest.mock("@/components/fallback-cover", () => ({ FallbackCover: () => null }));
jest.mock("@/lib/library", () => ({ saveLibraryEntry: jest.fn() }));
jest.mock("@/lib/report-error", () => ({ logError: jest.fn(), showError: jest.fn() }));
let mockHidden = new Set<string>();
jest.mock("@/lib/content-types", () => ({ useHiddenTypes: () => mockHidden }));

jest.mock("@/components/media-menu", () => ({ useMediaMenu: () => ({ open: jest.fn(), menu: null }) }));

const TODAY = "2026-12-26";
const r = (id: string, label: string, type = "movie", date = TODAY) => ({
  id,
  type,
  title: `Ad ${id}`,
  posterUrl: null,
  date,
  label,
});

async function open(data: unknown, props: Partial<React.ComponentProps<typeof DayReleaseList>> = {}) {
  mockDb.respond("fn:day-releases", data ? { data } : { error: { message: "ağ" } });
  await render(<DayReleaseList date={TODAY} today={TODAY} userId="me" shown={[]} {...props} />);
  await act(async () => {});
}

beforeEach(() => {
  jest.clearAllMocks();
  mockDb.reset();
  clearDayReleases();
  clearNotSuggested();
  mockHidden = new Set();
});

it("vizyondaki ile dijitaldeki ayrı yazılır", async () => {
  await open({ day: [r("1", "theater"), r("2", "digital"), r("3", "season", "tv")], week: [] });
  expect(screen.getByText(t("calendar.outToday"))).toBeTruthy();
  expect(screen.getByText(t("calendar.inTheaters"))).toBeTruthy();
  expect(screen.getByText(t("calendar.digital"))).toBeTruthy();
  expect(screen.getByText(t("calendar.newSeason"))).toBeTruthy();
});

it("+ ile listeye eklenir; zaten ekli olanın düğmesi kapalı", async () => {
  mockDb.respond("from:user_library", { data: [{ media_id: "2" }] });
  await open({ day: [r("1", "digital"), r("2", "digital")], week: [] });
  expect(screen.getByLabelText(`Ad 2: ${t("calendar.added")}`)).toBeDisabled();
  await fireEvent.press(screen.getByLabelText(`Ad 1: ${t("calendar.addToList")}`));
  expect(saveLibraryEntry).toHaveBeenCalledWith("me", "1", { status: "planned", rating: null });
  expect(await screen.findByLabelText(`Ad 1: ${t("calendar.added")}`)).toBeDisabled();
});

it("eklenemezse hata gösterir, düğme açık kalır", async () => {
  jest.mocked(saveLibraryEntry).mockRejectedValueOnce(new Error("ağ"));
  await open({ day: [r("1", "digital")], week: [] });
  await fireEvent.press(screen.getByLabelText(`Ad 1: ${t("calendar.addToList")}`));
  expect(showError).toHaveBeenCalled();
  expect(screen.getByLabelText(`Ad 1: ${t("calendar.addToList")}`)).toBeEnabled();
});

it("kullanıcı seçmediyse gün; gün boşsa hafta gösterilir", async () => {
  await open({ day: [], week: [r("1", "release", "game", "2026-12-25")] });
  expect(screen.getByRole("button", { name: t("calendar.outLast7") })).toBeSelected();
  expect(screen.getByText(`${t("calendar.released")} · ${dayTitle("2026-12-25")}`, { exact: false })).toBeTruthy();
});

it("gün ile son 7 gün arasında seçim yapılır; hafta seçimi hatırlanır", async () => {
  const data = { day: [r("1", "digital")], week: [r("2", "digital", "movie", "2026-12-24")] };
  await open(data);
  expect(screen.getByRole("button", { name: t("calendar.outToday") })).toBeSelected();
  expect(screen.queryByText("Ad 2")).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: t("calendar.outLast7") }));
  expect(screen.getByText("Ad 1")).toBeTruthy();
  expect(screen.getByText("Ad 2")).toBeTruthy();
  await screen.unmount();
  await open(data);
  expect(screen.getByRole("button", { name: t("calendar.outLast7") })).toBeSelected();
  await fireEvent.press(screen.getByRole("button", { name: t("calendar.outToday") }));
  expect(screen.queryByText("Ad 2")).toBeNull();
  expect(await savedRange()).toBeNull();
});

it("gün seçiliyken gün boşsa boş yazar, gelecek günde seçim yok", async () => {
  await open({ day: [], week: [r("1", "digital", "movie", "2026-12-24")] });
  await fireEvent.press(screen.getByRole("button", { name: t("calendar.outToday") }));
  expect(screen.getByText(t("calendar.outNothing"))).toBeTruthy();
  await screen.unmount();
  await open({ day: [r("1", "release", "game", "2026-12-29")], week: [] }, { date: "2026-12-29" });
  expect(screen.queryByText(t("calendar.outLast7"))).toBeNull();
  expect(screen.queryByText(t("calendar.outWeekBefore"))).toBeNull();
});

it("gizlenen tür ve günün kendi listesindeki tekrar gösterilmez", async () => {
  mockHidden = new Set(["game"]);
  await open({ day: [r("1", "release", "game"), r("2", "digital"), r("3", "digital")], week: [] }, { shown: ["2"] });
  expect(screen.queryByText("Ad 1")).toBeNull();
  expect(screen.queryByText("Ad 2")).toBeNull();
  expect(screen.getByText("Ad 3")).toBeTruthy();
});

it("Bunu bana önerme denen hemen kaybolur", async () => {
  await open({ day: [r("1", "digital"), r("2", "digital")], week: [] });
  await act(async () => notSuggest("me", { id: "1", title: "Ad 1" }));
  expect(screen.queryByText("Ad 1")).toBeNull();
  expect(screen.getByText("Ad 2")).toBeTruthy();
});

it("beşten fazlası düğmeyle açılır", async () => {
  await open({ day: ["1", "2", "3", "4", "5", "6"].map((x) => r(x, "digital")), week: [] });
  expect(screen.queryByText("Ad 6")).toBeNull();
  await fireEvent.press(screen.getByText(t("calendar.showMore")));
  expect(screen.getByText("Ad 6")).toBeTruthy();
});

it("yüklenemezse söylenir; gelecek günün başlığı farklı", async () => {
  await open(null);
  expect(screen.getByText(t("calendar.outFailed"))).toBeTruthy();
  await screen.unmount();
  await open({ day: [r("1", "release", "game", "2026-12-29")], week: [] }, { date: "2026-12-29" });
  expect(screen.getByText(t("calendar.outLater"))).toBeTruthy();
  expect(screen.getByText(t("calendar.releases"))).toBeTruthy();
});

it("tür süzgeci yalnızca o türü getirir, gün değişince seçili kalır", async () => {
  await open({ day: ["1", "2", "3"].map((x) => r(x, "digital")), week: [r("9", "release", "game", "2026-12-24")] });
  expect(screen.queryByText("Ad 9")).toBeNull();
  const game = mediaTypeLabels().game;
  await fireEvent.press(screen.getByRole("button", { name: game }));
  expect(screen.queryByText("Ad 1")).toBeNull();
  expect(screen.getByText("Ad 9")).toBeTruthy();
  mockDb.respond("fn:day-releases", { data: { day: [r("4", "digital")], week: [] } });
  await screen.rerender(<DayReleaseList date="2026-12-20" today={TODAY} userId="me" shown={[]} />);
  await act(async () => {});
  expect(screen.queryByText("Ad 4")).toBeNull();
  expect(screen.getByText(t("calendar.outNothing"))).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: t("calendar.allTypes") }));
  expect(screen.getByText("Ad 4")).toBeTruthy();
});

it("kapatılan türün süzgeci çıkmaz; tek tür kaldıysa süzgeç yok", async () => {
  mockHidden = new Set(["game"]);
  await open({ day: [r("1", "digital")], week: [] });
  expect(screen.queryByRole("button", { name: mediaTypeLabels().game })).toBeNull();
  expect(screen.getByRole("button", { name: mediaTypeLabels().tv })).toBeTruthy();
  await screen.unmount();
  mockHidden = new Set(["game", "tv", "anime", "podcast", "youtube"]);
  await open({ day: [r("1", "digital")], week: [] });
  expect(screen.queryByText(t("calendar.allTypes"))).toBeNull();
});

it("animede yeni başlayan, yeni bölüm ve final ayrı yazılır", async () => {
  await open({
    day: [
      r("1", "series", "anime"),
      { ...r("2", "episode", "anime"), episode: 5 },
      { ...r("3", "finale", "anime"), episode: 12 },
    ],
    week: [],
  });
  expect(screen.getByText(t("calendar.newAnime"))).toBeTruthy();
  expect(screen.getByText(t("calendar.episodeOut", { n: 5 }))).toBeTruthy();
  expect(screen.getByText(`${t("calendar.finaleOut")} · ${t("calendar.episodeOut", { n: 12 })}`)).toBeTruthy();
});

it("dizi bölümünde sezon, podcastte yeni bölüm, kanalda videonun adı yazar", async () => {
  await open({
    day: [
      { ...r("1", "episode", "tv"), season: 3, episode: 5 },
      r("2", "new", "podcast"),
      { ...r("3", "new", "youtube"), detail: "Videonun adı" },
    ],
    week: [],
  });
  expect(screen.getByText(t("calendar.seasonEpisodeOut", { s: 3, n: 5 }))).toBeTruthy();
  expect(screen.getByText(t("calendar.newEpisode"))).toBeTruthy();
  expect(screen.getByText(t("calendar.newVideo"))).toBeTruthy();
  expect(screen.getByText("Videonun adı")).toBeTruthy();
});

it("Tümü'nde türler sırayla gelir; tek türde önceki günler yeniden eskiye", () => {
  const list = (defs: [string, string, string?][]) =>
    defs.map(([id, type, date]) => r(id, "release", type, date)) as DayRelease[];
  const ids = (l: DayRelease[]) => l.map((x) => x.id);
  const day = list([
    ["a1", "anime"],
    ["a2", "anime"],
    ["a3", "anime"],
    ["f1", "movie"],
    ["o1", "game"],
    ["f2", "movie"],
    ["y1", "youtube"],
  ]);
  expect(ids(pickReleases({ day, week: [] }, "day", null, () => false))).toEqual([
    "f1",
    "a1",
    "o1",
    "y1",
    "f2",
    "a2",
    "a3",
  ]);
  const week = list([
    ["a1", "anime", "2026-12-22"],
    ["a2", "anime", "2026-12-24"],
    ["f1", "movie", "2026-12-21"],
  ]);
  expect(ids(pickReleases({ day: [], week }, "week", null, () => false))).toEqual(["f1", "a1", "a2"]);
  expect(ids(pickReleases({ day: [], week }, "week", "anime", () => false))).toEqual(["a2", "a1"]);
});
