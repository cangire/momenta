import { assertEquals } from "jsr:@std/assert@1";

import {
  addDays,
  channelDays,
  type DayItem,
  interleave,
  mainChannels,
  pickDay,
  validDay,
  weekStart,
  worthShowing,
} from "./day-releases.ts";
import { anilistAiring } from "./anilist.ts";
import { tooOften } from "./episodes.ts";
import { igdbReleasedBetween } from "./igdb.ts";
import { podcastsOutBetween } from "./itunes.ts";
import { stubFetch } from "./testing/fetch-stub.ts";
import { type DatedRelease, tmdbMoviesOn, tmdbTvAiring } from "./tmdb.ts";
import { popularChannels } from "./youtube.ts";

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
    assertEquals(
      q.map((p) => p.get("with_release_type")),
      ["4", "2|3"],
    );
    assertEquals(
      [q[0].get("region"), q[0].get("release_date.gte"), q[0].get("release_date.lte")],
      ["TR", TODAY, TODAY],
    );
  } finally {
    stub.restore();
  }
});

Deno.test(
  "tmdbTvAiring: yeni dizi, bölüm, sezon başlangıcı, final; anime ve bilinmeyen yeni dizi yok, hata yutulur",
  async () => {
    const eps = (l: [number, string, string?][]) => ({
      episodes: l.map(([episode_number, air_date, episode_type]) => ({ episode_number, air_date, episode_type })),
    });
    const show = (id: number, more = {}) => ({
      id,
      name: `Dizi ${id}`,
      first_air_date: "2024-01-01",
      popularity: 50,
      genre_ids: [],
      ...more,
    });
    const stub = stubFetch((url) => {
      const p = url.pathname.replace("/3/tv/", "");
      if (p === "10")
        return {
          seasons: [
            { season_number: 0, air_date: "2026-12-24" },
            { season_number: 1, air_date: "2024-01-01" },
            { season_number: 2, air_date: "2026-12-23" },
            { season_number: 3, air_date: "2027-10-01" },
          ],
        };
      if (p === "10/season/2")
        return eps([
          [1, "2026-12-23"],
          [2, "2026-12-23"],
          [3, "2026-12-30"],
        ]);
      if (p === "11") return { seasons: [{ season_number: 4, air_date: "2026-11-01" }] };
      if (p === "11/season/4")
        return eps([
          [7, "2026-12-14"],
          [8, "2026-12-21", "standard"],
          [9, "2026-12-25", "finale"],
        ]);
      if (p === "12") throw new Error("ağ");
      const q = url.searchParams;
      if (q.has("first_air_date.gte"))
        return {
          results: [
            show(1, { first_air_date: "2026-12-24" }),
            show(2, { first_air_date: "2026-12-24", popularity: 6 }),
            show(3, { first_air_date: "2026-12-24", popularity: 6, original_language: "tr" }),
            show(4, { first_air_date: "2026-12-24", genre_ids: [16], origin_country: ["JP"] }),
          ],
        };
      if (q.get("with_original_language") === "tr") return { results: [show(11), show(12)] };
      assertEquals(q.get("vote_count.gte"), "200");
      return { results: [show(1, { first_air_date: "2026-12-24" }), show(10), show(11)] };
    });
    try {
      const out = await tmdbTvAiring("2026-12-21", "2026-12-27");
      assertEquals(
        out.map((r) => [r.item.external_id, r.date, r.label, r.season, r.episode]),
        [
          ["tv:1", "2026-12-24", "series", undefined, undefined],
          ["tv:3", "2026-12-24", "series", undefined, undefined],
          ["tv:10", "2026-12-23", "season", 2, undefined],
          ["tv:11", "2026-12-21", "episode", 4, 8],
          ["tv:11", "2026-12-25", "finale", 4, 9],
        ],
      );
    } finally {
      stub.restore();
    }
  },
);

Deno.test("tooOften: haftada 3'ten çok yayın; haftalık ve az tarihli değil", () => {
  assertEquals(tooOften(["2026-12-26", "2026-12-25", "2026-12-25", "2026-12-24"]), true);
  assertEquals(tooOften(["2026-12-26", "2026-12-26", "2026-12-26", "2026-12-26"]), true);
  assertEquals(tooOften(["2026-12-26", "2026-12-19", "2026-12-12", "2026-12-05"]), false);
  assertEquals(tooOften(["2026-12-23", "2026-12-22", "2026-12-16", "2026-12-15", "2026-12-10"]), false);
  assertEquals(tooOften(["2026-12-26", "2026-12-25", "2026-12-24"]), false);
});

Deno.test("podcastsOutBetween: aralıktaki bölümler Türkiye günüyle ve adıyla; her gün yayınlanan yok", async () => {
  const pod = (collectionId: number) => ({
    wrapperType: "track",
    collectionId,
    collectionName: `P${collectionId}`,
    artistName: "x",
    artworkUrl600: "https://p/a.jpg",
  });
  const ep = (collectionId: number, trackName: string, releaseDate: string) => ({
    wrapperType: "podcastEpisode",
    collectionId,
    trackName,
    releaseDate,
  });
  const stub = stubFetch((url) => {
    if (url.pathname.includes("toppodcasts"))
      return { feed: { entry: [1, 2].map((n) => ({ id: { attributes: { "im:id": String(n) } } })) } };
    if (!url.searchParams.has("entity")) return { results: [pod(2), pod(1)] };
    return {
      results: [
        pod(1),
        ep(1, "yeni", "2026-12-25T22:00:00Z"),
        ep(1, "geçen hafta", "2026-12-18T10:00:00Z"),
        pod(2),
        ...["26", "25", "24", "23"].map((d) => ep(2, "günlük", `2026-12-${d}T10:00:00Z`)),
      ],
    };
  });
  try {
    const out = await podcastsOutBetween("2026-12-21", "2026-12-27");
    assertEquals(
      out.map((r) => [r.item.external_id, r.date, r.label, r.detail]),
      [["podcast:1", TODAY, "new", "yeni"]],
    );
    assertEquals(out.every(worthShowing), true);
  } finally {
    stub.restore();
  }
});

Deno.test(
  "popularChannels: Türkiye'den, çocuk içeriği olmayan büyük kanallar, kategoriler karışık; bir kategori düşse de sürer",
  async () => {
    Deno.env.set("YOUTUBE_API_KEY", "k");
    const ch = (id: string, more: Record<string, unknown> = {}) => ({
      id,
      snippet: {
        title: id,
        country: "TR",
        thumbnails: { high: { url: "https://p/c.jpg" } },
        ...(more.snippet as object),
      },
      statistics: { subscriberCount: String(more.subs ?? 900000) },
      status: { madeForKids: more.kids ?? false },
    });
    const stub = stubFetch((url) => {
      if (url.pathname.endsWith("/search")) {
        const cat = url.searchParams.get("videoCategoryId");
        if (cat === "23") throw new Error("ağ");
        const ids = cat === "24" ? ["a", "a", "cocuk", "b"] : cat === "22" ? ["c", "yabanci", "kucuk"] : [];
        return { items: ids.map((channelId) => ({ snippet: { channelId } })) };
      }
      if (url.pathname.endsWith("/channels"))
        return {
          items: [
            ch("b"),
            ch("a"),
            ch("c"),
            ch("cocuk", { kids: true }),
            ch("yabanci", { snippet: { country: "US" } }),
            ch("kucuk", { subs: 1000 }),
          ],
        };
      return {};
    });
    try {
      const out = await popularChannels(new Date("2026-12-26T12:00:00Z"));
      assertEquals(
        out.map((c) => c.title),
        ["a", "c", "b"],
      );
      const q = stub.calls.find((c) => c.url.pathname.endsWith("/search"))!.url.searchParams;
      assertEquals(
        [q.get("order"), q.get("regionCode"), q.get("publishedAfter")],
        ["viewCount", "TR", "2026-11-26T12:00:00.000Z"],
      );
    } finally {
      stub.restore();
      Deno.env.delete("YOUTUBE_API_KEY");
    }
  },
);

Deno.test("channelDays: her gün video koyan kanal ve kısa videolar gösterilmez", () => {
  const c = { id: "k", title: "Kanal", poster_url: "https://p/c.jpg", metadata: {} };
  const v = (d: string, short = false) => ({ title: d, date: `2026-12-${d}T10:00:00Z`, short });
  assertEquals(
    channelDays(
      c,
      ["26", "25", "24", "23"].map((d) => v(d)),
      "2026-12-21",
      "2026-12-27",
    ),
    [],
  );
  const weekly = [v("26", true), v("25"), v("24", true), v("23", true), v("22", true), v("18")];
  assertEquals(
    channelDays(c, weekly, "2026-12-21", "2026-12-27").map((r) => r.date),
    ["2026-12-25"],
  );
});

Deno.test("tmdbTvAiring: günlük dizide sıradan bölümler yok, final var", async () => {
  const stub = stubFetch((url) => {
    if (url.pathname === "/3/tv/5") return { seasons: [{ season_number: 1, air_date: "2026-12-01" }] };
    if (url.pathname === "/3/tv/5/season/1")
      return {
        episodes: ["21", "22", "23", "24", "25"].map((d, i) => ({
          episode_number: 60 + i,
          air_date: `2026-12-${d}`,
          episode_type: d === "25" ? "finale" : "standard",
        })),
      };
    return {
      results: url.searchParams.has("with_original_language")
        ? [{ id: 5, name: "Günlük", first_air_date: "2026-12-01", genre_ids: [] }]
        : [],
    };
  });
  try {
    const out = await tmdbTvAiring("2026-12-21", "2026-12-27");
    assertEquals(
      out.map((r) => [r.date, r.label]),
      [["2026-12-25", "finale"]],
    );
  } finally {
    stub.restore();
  }
});

Deno.test("mainChannels: aboneye göre; başka dildeki kopya, okunamayan ad ve kapaksız yok", () => {
  const ch = (handle: string, vote_count: number, title = handle, poster_url: string | null = "https://p/c.jpg") => ({
    id: handle,
    title,
    poster_url,
    metadata: { handle: `@${handle}`, vote_count, yt_channel_id: "UC" + handle },
  });
  const rows = [
    ch("kurz_es", 900),
    ch("ozcan", 6000),
    ch("kurzgesagt_es", 2000),
    ch("kurzgesagt", 25000),
    ch("kore", 700, "한눈에"),
    ch("bos", 800, "bos", null),
  ];
  assertEquals(
    mainChannels(rows, 10).map((c) => c.id),
    ["kurzgesagt", "ozcan", "kurz_es"],
  );
  assertEquals(mainChannels(rows, 1).length, 1);
});

Deno.test("channelDays: günde en yeni video, aralık dışı ve tarihsiz atlanır", () => {
  const c = { id: "k", title: "Kanal", poster_url: "https://p/c.jpg", metadata: {} };
  const out = channelDays(
    c,
    [
      { title: "sabah", date: "2026-12-26T06:00:00+00:00" },
      { title: "akşam", date: "2026-12-26T18:00:00+00:00" },
      { title: "gece", date: "2026-12-24T21:30:00+00:00" },
      { title: "eski", date: "2026-12-10T10:00:00+00:00" },
      { title: "tarihsiz", date: null },
    ],
    "2026-12-21",
    "2026-12-27",
  );
  assertEquals(
    out.map((r) => [r.date, r.detail, r.label]),
    [
      [TODAY, "akşam", "new"],
      ["2026-12-25", "gece", "new"],
    ],
  );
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
    assertEquals(
      (await run(TODAY)).map((r) => r.date),
      ["2026-12-29"],
    );
    assertEquals(
      (await run("2027-01-05")).map((r) => r.date),
      ["2026-12-29", "2026-12-31"],
    );
    const body = stub.calls.find((c) => c.url.hostname === "api.igdb.com")!.body;
    assertEquals(
      body.includes(`first_release_date >= ${at("2026-12-28")} & first_release_date < ${at("2027-01-04")}`),
      true,
    );
  } finally {
    stub.restore();
  }
});

Deno.test(
  "anilistAiring: Türkiye günü, bilinirlik sırası, başlangıç / bölüm / final; sayfalar ve yetişkin süzgeci",
  async () => {
    const at = (iso: string) => Date.parse(iso) / 1000;
    const air = (id: number, episode: number, iso: string, popularity: number, more = {}) => ({
      airingAt: at(iso),
      episode,
      media: {
        id,
        title: { english: `Anime ${id}` },
        format: "TV",
        genres: [],
        popularity,
        episodes: 12,
        coverImage: { large: "https://p/a.jpg" },
        ...more,
      },
    });
    const pages = [
      // 22:30 UTC: Türkiye'de ertesi gün.
      [air(1, 5, "2026-12-24T22:30:00Z", 9000), air(2, 1, "2026-12-23T10:00:00Z", 100)],
      [
        air(3, 12, "2026-12-25T10:00:00Z", 50000),
        air(4, 1, "2026-12-25T10:00:00Z", 8000, { episodes: 1 }),
        air(5, 2, "2026-12-25T10:00:00Z", 90000, { isAdult: true }),
      ],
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
      assertEquals(
        out.filter(worthShowing).map((r) => r.item.external_id),
        ["anime:3", "anime:1", "anime:4"],
      );
    } finally {
      stub.restore();
    }
  },
);
