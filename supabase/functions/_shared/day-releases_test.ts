import { assertEquals } from "jsr:@std/assert@1";

import { addDays, type DayItem, interleave, pickDay, validDay, weekStart, worthShowing } from "./day-releases.ts";
import { anilistAiring } from "./anilist.ts";
import { igdbReleasedBetween } from "./igdb.ts";
import { stubFetch } from "./testing/fetch-stub.ts";
import { type DatedRelease, tmdbMoviesOn, tmdbTvStarting } from "./tmdb.ts";

Deno.env.set("TMDB_API_READ_TOKEN", "t");
Deno.env.set("TWITCH_CLIENT_ID", "test-id");
Deno.env.set("TWITCH_CLIENT_SECRET", "test-secret");

const TODAY = "2026-12-26"; // cumartesi

Deno.test("weekStart: pazartesiden başlar, yıl dönümünde de", () => {
  assertEquals(weekStart("2026-12-26"), "2026-12-21");
  assertEquals(weekStart("2026-12-21"), "2026-12-21");
  assertEquals(weekStart("2026-12-27"), "2026-12-21");
  assertEquals(weekStart("2027-01-01"), "2026-12-28");
});

Deno.test("validDay: biçim, gerçek gün ve aralık", () => {
  assertEquals(validDay(TODAY, TODAY), true);
  for (const d of ["2026-02-30", "26.12.2026", "", null, 5, addDays(TODAY, -91), addDays(TODAY, 366)])
    assertEquals(validDay(d, TODAY), false);
});

const release = (title: string, popularity: number, poster: string | null = "https://p/x.jpg", type = "movie") =>
  ({
    item: { title, type, poster_url: poster, metadata: { popularity } },
    date: TODAY,
    label: "digital",
  }) as unknown as DatedRelease;

Deno.test("worthShowing: afişsiz, okunamayan adlı ve bilinmeyen elenir; oyunda popülerlik aranmaz", () => {
  assertEquals(worthShowing(release("Dune", 40)), true);
  assertEquals(worthShowing(release("Dune", 40, null)), false);
  assertEquals(worthShowing(release("너의 그라운드", 40)), false);
  assertEquals(worthShowing(release("Az bilinen", 2)), false);
  assertEquals(worthShowing(release("Oyun", 0, "https://p/x.jpg", "game")), true);
});

Deno.test("interleave: kaynaklar sırayla", () => {
  assertEquals(interleave([[1, 2, 3], [], [4], [5, 6]]), [1, 4, 5, 2, 6, 3]);
});

const it = (id: string, date: string): DayItem => ({
  id,
  type: "movie",
  title: id,
  originalTitle: null,
  posterUrl: null,
  date,
  label: "digital",
});

Deno.test("pickDay: gün ve önceki 6 gün, tekrarsız, bilinirlik sırası korunur", () => {
  const r = pickDay(
    [
      it("a", TODAY),
      it("eski", "2026-12-19"),
      it("sinir", "2026-12-20"),
      it("dun", "2026-12-25"),
      it("a", "2026-12-24"),
      it("yarin", "2026-12-27"),
    ],
    TODAY,
    TODAY,
  );
  assertEquals([r.day.map((x) => x.id), r.week.map((x) => x.id)], [["a"], ["sinir", "dun"]]);
});

Deno.test("pickDay: sınır tür başına; çok film varken oyun listeden düşmez", () => {
  const films = Array.from({ length: 15 }, (_, i) => it(`f${i}`, TODAY));
  const { day } = pickDay([...films, { ...it("oyun", TODAY), type: "game" }], TODAY, TODAY);
  assertEquals([day.length, day.at(-1)!.id], [11, "oyun"]);
});

Deno.test("pickDay: gelecekteki boş günde önceki günler eklenmez", () => {
  assertEquals(pickDay([it("a", TODAY)], "2026-12-27", TODAY), { day: [], week: [] });
});

Deno.test("tmdbMoviesOn: Türkiye'nin o günkü çıkışı; tarih sorgudan, yanıttaki genel tarihten değil", async () => {
  const stub = stubFetch(() => ({ results: [{ id: 1, title: "Film", release_date: "2026-10-01", genre_ids: [] }] }));
  try {
    const [r] = await tmdbMoviesOn(TODAY, "digital");
    assertEquals([r.date, r.label, r.item.external_id], [TODAY, "digital", "movie:1"]);
    await tmdbMoviesOn(TODAY, "theater");
    const q = stub.calls.map((c) => c.url.searchParams);
    assertEquals(q.map((p) => p.get("with_release_type")), ["4", "2|3"]);
    assertEquals([q[0].get("region"), q[0].get("release_date.gte"), q[0].get("release_date.lte")], ["TR", TODAY, TODAY]);
  } finally {
    stub.restore();
  }
});

Deno.test("tmdbTvStarting: yeni diziler ve sezonu bu aralıkta başlayanlar; anime ve süren sezon yok", async () => {
  const stub = stubFetch((url) => {
    if (url.pathname === "/3/tv/10") return { seasons: [{ season_number: 1, air_date: "2024-01-01" }, { season_number: 2, air_date: "2026-12-23" }] };
    if (url.pathname === "/3/tv/11") return { seasons: [{ season_number: 1, air_date: "2026-11-01" }] };
    if (url.searchParams.has("first_air_date.gte"))
      return {
        results: [
          { id: 1, name: "Yeni", first_air_date: "2026-12-24", genre_ids: [] },
          { id: 2, name: "Anime", first_air_date: "2026-12-24", genre_ids: [16], origin_country: ["JP"] },
        ],
      };
    return {
      results: [
        { id: 1, name: "Yeni", first_air_date: "2026-12-24" },
        { id: 10, name: "Dönen", first_air_date: "2024-01-01" },
        { id: 11, name: "Süren", first_air_date: "2026-11-01" },
      ],
    };
  });
  try {
    const out = await tmdbTvStarting("2026-12-21", "2026-12-27");
    assertEquals(out.map((r) => [r.item.external_id, r.date, r.label]), [
      ["tv:1", "2026-12-24", "series"],
      ["tv:10", "2026-12-23", "season"],
    ]);
  } finally {
    stub.restore();
  }
});

Deno.test("igdbReleasedBetween: gün sınırları; tahmini çeyrek sonu yalnızca gelecekteyse elenir", async () => {
  const at = (d: string) => Date.parse(`${d}T00:00:00Z`) / 1000;
  const stub = stubFetch((url) =>
    url.hostname === "id.twitch.tv"
      ? { access_token: "tok", expires_in: 3600 }
      : [
          { id: 1, name: "Oyun", first_release_date: at("2026-12-29") },
          { id: 2, name: "Tahmini", first_release_date: at("2026-12-31") },
        ],
  );
  try {
    const run = (today: string) => igdbReleasedBetween("2026-12-28", "2027-01-03", today);
    assertEquals((await run(TODAY)).map((r) => r.date), ["2026-12-29"]);
    assertEquals((await run("2027-01-05")).map((r) => r.date), ["2026-12-29", "2026-12-31"]);
    const body = stub.calls.find((c) => c.url.hostname === "api.igdb.com")!.body;
    assertEquals(body.includes(`first_release_date >= ${at("2026-12-28")} & first_release_date < ${at("2027-01-04")}`), true);
  } finally {
    stub.restore();
  }
});

Deno.test("anilistAiring: Türkiye günü, bilinirlik sırası, başlangıç / bölüm / final; sayfalar ve yetişkin süzgeci", async () => {
  const at = (iso: string) => Date.parse(iso) / 1000;
  const air = (id: number, episode: number, iso: string, popularity: number, more = {}) => ({
    airingAt: at(iso),
    episode,
    media: { id, title: { english: `Anime ${id}` }, format: "TV", genres: [], popularity, episodes: 12, coverImage: { large: "https://p/a.jpg" }, ...more },
  });
  const pages = [
    // 22:30 UTC: Türkiye'de ertesi gün.
    [air(1, 5, "2026-12-24T22:30:00Z", 9000), air(2, 1, "2026-12-23T10:00:00Z", 100)],
    [air(3, 12, "2026-12-25T10:00:00Z", 50000), air(4, 1, "2026-12-25T10:00:00Z", 8000, { episodes: 1 }), air(5, 2, "2026-12-25T10:00:00Z", 90000, { isAdult: true })],
  ];
  const stub = stubFetch((_u, body) => {
    const page = JSON.parse(body).variables.page as number;
    return { data: { Page: { pageInfo: { hasNextPage: page < 2 }, airingSchedules: pages[page - 1] } } };
  });
  try {
    const out = await anilistAiring("2026-12-21", "2026-12-27");
    assertEquals(stub.calls.length, 2);
    assertEquals(
      out.map((r) => [r.item.external_id, r.date, r.label, r.episode]),
      [
        ["anime:3", "2026-12-25", "finale", 12],
        ["anime:1", "2026-12-25", "episode", 5],
        ["anime:4", "2026-12-25", "release", undefined],
        ["anime:2", "2026-12-23", "series", undefined],
      ],
    );
    // Listesine ekleyeni çok az olan elenir.
    assertEquals(out.filter(worthShowing).map((r) => r.item.external_id), ["anime:3", "anime:1", "anime:4"]);
  } finally {
    stub.restore();
  }
});
