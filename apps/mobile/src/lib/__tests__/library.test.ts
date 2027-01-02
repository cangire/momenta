import { type MomoMoment, onMomoMoment } from "@/lib/momo-moment";
import type { LibraryItem } from "@momenta/shared";

import { refreshCalendarFor } from "@/lib/calendar";
import {
  listFinishedIn,
  addToPlanned,
  getLibraryEntry,
  importLibraryEntries,
  listInProgress,
  listLibrary,
  mergeDuplicates,
  removeLibraryEntry,
  saveLibraryEntries,
  saveLibraryEntry,
  saveProgress,
  titleKey,
} from "@/lib/library";
import { createSupabaseMock } from "@/test-utils/supabase-mock";

const mockDb = createSupabaseMock();
jest.mock("@/lib/supabase", () => ({
  get supabase() {
    return mockDb.supabase;
  },
}));
jest.mock("@/lib/calendar", () => ({ refreshCalendarFor: jest.fn(() => Promise.resolve()) }));

beforeEach(() => {
  mockDb.reset();
  jest.clearAllMocks();
});

describe("getLibraryEntry", () => {
  it("yalnızca kendi kaydını sorgular ve alanları eşler", async () => {
    mockDb.respond("from:user_library", {
      data: {
        status: "in_progress",
        rating: 8,
        owned: true,
        owned_platform: "steam",
        watch_provider: "Netflix",
        updated_at: "2026-12-01",
        progress_season: 2,
        progress_episode: null,
        kept_season: 4,
        kept_episode: 3,
      },
    });
    expect(await getLibraryEntry("u1", "m1")).toEqual({
      status: "in_progress",
      rating: 8,
      owned: true,
      ownedPlatform: "steam",
      watchProvider: "Netflix",
      updatedAt: "2026-12-01",
      progress: { season: 2, episode: 0 },
      kept: { season: 4, episode: 3 },
    });
    // user_library herkese açık okunur: user_id filtresi şart.
    expect(mockDb.call("from:user_library").args("eq")).toEqual([
      ["user_id", "u1"],
      ["media_id", "m1"],
    ]);
  });

  it("kayıt yoksa null, hata varsa fırlatır", async () => {
    expect(await getLibraryEntry("u1", "m1")).toBeNull();
    mockDb.respond("from:user_library", { error: { message: "db" } });
    await expect(getLibraryEntry("u1", "m1")).rejects.toEqual({ message: "db" });
  });
});

describe("saveLibraryEntry", () => {
  const show = { type: "tv", season_episodes: [10, 8], last_aired: { season: 2, episode: 8 } };
  const upsertAfter = async (entry: object | null, media: object | null) => {
    mockDb.reset();
    mockDb.respond("from:user_library", { data: entry });
    mockDb.respond("from:media_items", { data: media });
    await saveLibraryEntry("u1", "m1", { status: "completed", rating: null });
    return mockDb.call("from:user_library", 1).first("upsert");
  };

  it("bitirdim deyince ilerleme son bölüme geçer", async () => {
    const last = { progress_season: 2, progress_episode: 8 };
    const watching = { status: "in_progress", progress_season: 1, progress_episode: 4 };
    expect(await upsertAfter(watching, show)).toMatchObject(last);
    expect(await upsertAfter(null, show)).toMatchObject(last);
  });

  it("zaten bitmişse (yeni sezon gelmiş olabilir) ve filmde ilerlemeye dokunmaz", async () => {
    const done = { status: "completed", progress_season: 1, progress_episode: 10 };
    expect(await upsertAfter(done, show)).not.toHaveProperty("progress_season");
    expect(await upsertAfter(null, { type: "movie" })).not.toHaveProperty("progress_season");
  });

  it("sahiplik verilmediyse mevcut değere dokunmaz, kaynak elle", async () => {
    await saveLibraryEntry("u1", "m1", { status: "completed", rating: 9 });
    // İlk çağrı eski kaydı okur (ilerleme son bölüme geçecek mi).
    const body = mockDb.call("from:user_library", 1).first("upsert") as Record<string, unknown>;
    expect(body).toMatchObject({ user_id: "u1", media_id: "m1", status: "completed", rating: 9, source: "manual" });
    expect(body).not.toHaveProperty("owned");
    expect(refreshCalendarFor).toHaveBeenCalledWith(["m1"]);
  });

  it("sahiplik verildiyse platformla yazılır; bırakılanda takvim tazelenmez", async () => {
    await saveLibraryEntry("u1", "m1", { status: "dropped", rating: null, owned: true, ownedPlatform: "ps5" });
    expect(mockDb.call("from:user_library").first("upsert")).toMatchObject({ owned: true, owned_platform: "ps5" });
    expect(refreshCalendarFor).not.toHaveBeenCalled();
  });

  it("izleme platformu verilince yazılır (null = kaldır), verilmezse dokunulmaz", async () => {
    await saveLibraryEntry("u1", "m1", { status: "in_progress", rating: null, watchProvider: "Netflix" });
    expect(mockDb.call("from:user_library").first("upsert")).toMatchObject({ watch_provider: "Netflix" });
    mockDb.reset();
    await saveLibraryEntry("u1", "m1", { status: "in_progress", rating: null, watchProvider: null });
    expect(mockDb.call("from:user_library").first("upsert")).toMatchObject({ watch_provider: null });
    mockDb.reset();
    await saveLibraryEntry("u1", "m1", { status: "completed", rating: 8 });
    expect(mockDb.call("from:user_library", 1).first("upsert")).not.toHaveProperty("watch_provider");
  });

  it("hata fırlatılır", async () => {
    mockDb.respond("from:user_library", { error: { message: "yetki" } });
    await expect(saveLibraryEntry("u1", "m1", { status: "planned", rating: null })).rejects.toEqual({
      message: "yetki",
    });
  });
});

describe("saveProgress", () => {
  it("listeye eklemede Momo susar, başlayınca ve bitirince konuşur", async () => {
    const kinds: string[] = [];
    const stop = onMomoMoment((m) => kinds.push(m.kind));
    for (const status of ["planned", "in_progress", "dropped", "completed"] as const)
      await saveLibraryEntry("u1", "m1", { status, rating: null });
    stop();
    expect(kinds).toEqual(["in_progress", "completed"]);
  });

  it("Momo'ya önceki yeri de bildirir; yeni kayıt başlama sayılır, geri alınan bölümde susar", async () => {
    const seen: MomoMoment[] = [];
    const stop = onMomoMoment((m) => seen.push(m));
    await saveProgress("u1", "m1", { season: 1, episode: 3 });
    for (const episode of [4, 2]) {
      mockDb.respond("from:user_library", {
        data: { status: "in_progress", progress_season: 1, progress_episode: 3 },
      });
      await saveProgress("u1", "m1", { season: 1, episode });
    }
    stop();
    expect(seen).toEqual([
      { mediaId: "m1", kind: "in_progress", season: 1, episode: 3 },
      { mediaId: "m1", kind: "progress", season: 1, episode: 4, from: { season: 1, episode: 3 } },
    ]);
  });

  it("kayıt yoksa izliyorum olarak oluşturur", async () => {
    await saveProgress("u1", "m1", { season: 1, episode: 3 });
    expect(mockDb.call("from:user_library", 1).first("insert")).toMatchObject({
      status: "in_progress",
      progress_season: 1,
      progress_episode: 3,
      source: "manual",
    });
  });

  it("kayıt varsa yalnızca ilerlemeyi yazar; durum aynıysa updated_at'e dokunmaz", async () => {
    mockDb.respond("from:user_library", { data: { status: "in_progress" } });
    await saveProgress("u1", "m1", { season: 2, episode: 1 }, "in_progress");
    const update = mockDb.call("from:user_library", 1);
    expect(update.first("update")).toEqual({ progress_season: 2, progress_episode: 1 });
    expect(update.args("eq")).toEqual([
      ["user_id", "u1"],
      ["media_id", "m1"],
    ]);
  });

  it("durum değişince updated_at da yazılır", async () => {
    mockDb.respond("from:user_library", { data: { status: "in_progress" } });
    await saveProgress("u1", "m1", { season: 5, episode: 10 }, "completed");
    expect(mockDb.call("from:user_library", 1).first("update")).toMatchObject({
      status: "completed",
      updated_at: expect.any(String),
    });
  });
});

it("removeLibraryEntry yalnızca kendi kaydını siler", async () => {
  await removeLibraryEntry("u1", "m1");
  const c = mockDb.call("from:user_library");
  expect(c.args("delete")).toHaveLength(1);
  expect(c.args("eq")).toEqual([
    ["user_id", "u1"],
    ["media_id", "m1"],
  ]);
});

describe("saveLibraryEntries", () => {
  it("boş listede istek atmaz", async () => {
    await saveLibraryEntries("u1", [], { status: "planned" });
    expect(mockDb.calls).toHaveLength(0);
  });

  it("sahip değilse platform boşaltılır", async () => {
    await saveLibraryEntries("u1", ["a", "b"], { status: "planned", owned: false, ownedPlatform: "steam" });
    const rows = mockDb.call("from:user_library").first("upsert") as Record<string, unknown>[];
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ media_id: "a", owned: false, owned_platform: null, source: "manual" });
  });
});

it("importLibraryEntries 200'lük parçalarla gönderir", async () => {
  const entries = Array.from({ length: 250 }, (_, i) => ({ mediaId: `m${i}`, status: "completed" as const }));
  await importLibraryEntries(entries);
  expect(mockDb.count("rpc:import_library")).toBe(2);
  const second = mockDb.call("rpc:import_library", 1).first("rpc") as { p_items: unknown[] };
  expect(second.p_items).toHaveLength(50);
  expect(second.p_items[0]).toEqual({ media_id: "m200", status: "completed", rating: null });
  await importLibraryEntries([{ mediaId: "m1", status: "completed", finishedOn: "2024-05-31" }]);
  const dated = mockDb.call("rpc:import_library", 2).first("rpc") as { p_items: unknown[] };
  expect(dated.p_items).toEqual([{ media_id: "m1", status: "completed", rating: null, finished_on: "2024-05-31" }]);
});

describe("listLibrary", () => {
  const row = (p: Record<string, unknown>, m: Record<string, unknown> | null) => ({
    status: "completed",
    rating: null,
    owned: false,
    owned_platform: null,
    source: "manual",
    updated_at: "2026-12-01",
    playtime_minutes: null,
    progress_season: null,
    progress_episode: null,
    ...p,
    media_items: m && {
      id: "m",
      type: "tv",
      title: "Dizi",
      original_title: null,
      year: 2020,
      poster_url: null,
      genres: [],
      ...m,
    },
  });

  it("1000'den büyük kütüphane sayfa sayfa, eksiksiz okunur", async () => {
    const page = (n: number, from: number) =>
      Array.from({ length: n }, (_, i) => row({}, { id: `m${from + i}`, title: `Ad ${from + i}` }));
    mockDb.respond("from:user_library", { data: page(1000, 0) });
    mockDb.respond("from:user_library", { data: page(250, 1000) });
    expect(await listLibrary("me")).toHaveLength(1250);
    expect(mockDb.count("from:user_library")).toBe(2);
    expect(mockDb.call("from:user_library", 1).args("range")).toEqual([[1000, 1999]]);
  });

  it("silinmiş içerikler atılır, takip bilgisi yalnızca devam edenlerde", async () => {
    mockDb.respond("from:user_library", {
      data: [
        row(
          { status: "in_progress" },
          { id: "a", title: "A", season_episodes: [10, "8"], publish_status: "releasing" },
        ),
        row({}, { id: "b", title: "B" }),
        row({}, null),
      ],
    });
    const items = await listLibrary("u1");
    expect(items.map((i) => i.media.id)).toEqual(["a", "b"]);
    expect(items[0].track).toEqual({ seasonEpisodes: [10, 8], readTotal: null, ongoing: true, videoSeries: false });
    expect(items[1].track).toBeNull();
    // added_at yoksa (eski sunucu) son güncelleme kullanılır.
    expect(items[0].addedAt).toBe("2026-12-01");
    expect(mockDb.call("from:user_library").args("eq")).toEqual([["user_id", "u1"]]);
  });

  it("listInProgress: yalnızca devam edenler, tekrarlar birleşir, sınır uygulanır", async () => {
    mockDb.respond("from:user_library", {
      data: [
        row({ status: "in_progress", progress_season: 1, progress_episode: 3 }, { id: "a", title: "A" }),
        row({ status: "in_progress" }, { id: "a2", title: "A" }),
        row({ status: "in_progress" }, { id: "b", title: "B" }),
        row({ status: "in_progress" }, { id: "c", title: "C" }),
      ],
    });
    const items = await listInProgress("u1", 2);
    expect(items.map((i) => i.media.title)).toEqual(["A", "B"]);
    expect(items[0].progress).toEqual({ season: 1, episode: 3 });
    expect(mockDb.call("from:user_library").args("eq")).toEqual([
      ["user_id", "u1"],
      ["status", "in_progress"],
    ]);
    expect(mockDb.call("from:user_library").args("limit")).toEqual([[4]]);
  });
});

describe("mergeDuplicates", () => {
  const item = (p: Partial<LibraryItem> & { title: string; id: string }): LibraryItem =>
    ({
      status: "planned",
      rating: null,
      updatedAt: "2026-12-01",
      owned: false,
      ownedPlatform: null,
      playtimeMinutes: null,
      source: "manual",
      progress: null,
      track: null,
      ...p,
      media: { id: p.id, type: "game", title: p.title, originalTitle: null, year: null, posterUrl: null, genres: [] },
    }) as LibraryItem;

  it("birleşen kayıtlarda en eski ekleme tarihi kalır", () => {
    const [merged] = mergeDuplicates([
      { ...item({ id: "1", title: "Hades" }), addedAt: "2026-05-01" },
      { ...item({ id: "2", title: "Hades" }), addedAt: "2025-01-01" },
    ]);
    expect(merged.addedAt).toBe("2025-01-01");
  });

  it("aynı oyun farklı platformlardan tek kartta: en ileri durum, en yüksek puan, toplam süre", () => {
    const [merged, ...rest] = mergeDuplicates([
      item({
        id: "1",
        title: "DOOM™ Eternal",
        status: "in_progress",
        rating: 7,
        playtimeMinutes: 60,
        ownedPlatform: "steam",
        owned: true,
      }),
      item({
        id: "2",
        title: "Doom Eternal",
        status: "completed",
        rating: 9,
        playtimeMinutes: 30,
        ownedPlatform: "xbox",
      }),
    ]);
    expect(rest).toHaveLength(0);
    expect(merged).toMatchObject({
      status: "completed",
      rating: 9,
      playtimeMinutes: 90,
      owned: true,
      mergedSources: ["steam", "xbox"],
      mergedMediaIds: ["1", "2"],
    });
    expect(merged.media.id).toBe("1"); // en yeni kayıt kartın sayfası
  });

  it("farklı türde aynı başlık birleşmez", () => {
    const a = item({ id: "1", title: "Dune" });
    const b = {
      ...item({ id: "2", title: "Dune" }),
      media: { ...item({ id: "2", title: "Dune" }).media, type: "book" },
    };
    expect(mergeDuplicates([a, b as LibraryItem])).toHaveLength(2);
  });
});

describe("titleKey", () => {
  it("marka işaretleri, büyük harf, Türkçe I ve aksanlar fark etmez", () => {
    expect(titleKey("game", "DOOM™ Eternal")).toBe(titleKey("game", "Doom Eternal"));
    expect(titleKey("game", "INSIDE")).toBe(titleKey("game", "Inside"));
    expect(titleKey("game", "Pokémon® Legends")).toBe(titleKey("game", "Pokemon Legends"));
    expect(titleKey("book", "İnce Memed")).toBe(titleKey("book", "ince memed"));
  });
  it("tür ve farklı başlık ayrı kalır", () => {
    expect(titleKey("game", "Dune")).not.toBe(titleKey("book", "Dune"));
    expect(titleKey("game", "Doom")).not.toBe(titleKey("game", "Doom II"));
  });
});

it("listedekileri sonraya eklerken kütüphanede olanlara dokunmaz, yeni eklenenleri sayar", async () => {
  mockDb.respond("from:user_library", { data: [{ media_id: "a" }] });
  expect(await addToPlanned("me", ["a", "b"])).toBe(1);
  expect(mockDb.call("from:user_library").args("upsert")[0]).toEqual([
    [
      { user_id: "me", media_id: "a", status: "planned", source: "manual" },
      { user_id: "me", media_id: "b", status: "planned", source: "manual" },
    ],
    { onConflict: "user_id,media_id", ignoreDuplicates: true },
  ]);
});

it("yılın bitenleri bitirme tarihine göre: sonradan puanlanan eski film yok, tekrar okunan var", async () => {
  const row = (id: string, finished_on: string | null, past_finishes: (string | null)[] = []) => ({
    status: "completed",
    source: "manual",
    updated_at: "2026-12-01",
    finished_on,
    past_finishes,
    media_items: { id, type: "movie", title: id, genres: [] },
  });
  mockDb.respond("from:user_library", {
    data: [
      row("bilinmiyor", null, [null]),
      row("mart", "2026-03-01"),
      row("eski", "2023-05-01", ["2021-01-01"]),
      row("tekrar", "2027-01-02", ["2026-08-01", "2020-01-01"]),
    ],
  });
  expect((await listFinishedIn("me", 2026)).map((i) => i.media.id)).toEqual(["tekrar", "mart"]);
});
