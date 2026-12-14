import { assert, assertEquals, assertRejects, assertStringIncludes } from "jsr:@std/assert@1";
import {
  getIgdbCompany,
  getIgdbDetail,
  igdbDiscover,
  igdbIdForSteam,
  igdbReleaseDate,
  igdbTrailerKey,
  igdbUpcoming,
  searchIgdb,
  searchIgdbCompanies,
} from "./igdb.ts";
import { stubFetch } from "./testing/fetch-stub.ts";

Deno.env.set("TWITCH_CLIENT_ID", "test-id");
Deno.env.set("TWITCH_CLIENT_SECRET", "test-secret");

/** Twitch token isteğine cevap verir; IGDB uç noktalarına `api` ile. */
async function withIgdb<T>(
  api: (endpoint: string, body: string) => unknown,
  fn: (bodies: () => string[]) => Promise<T>,
) {
  const stub = stubFetch((url, body) => {
    if (url.hostname === "id.twitch.tv") return { access_token: "tok", expires_in: 3600 };
    return api(url.pathname.replace("/v4/", ""), body);
  });
  try {
    return await fn(() => stub.calls.filter((c) => c.url.hostname === "api.igdb.com").map((c) => c.body));
  } finally {
    stub.restore();
  }
}

const unix = (iso: string) => Date.parse(iso) / 1000;

Deno.test("searchIgdb: alanları eşler, Steam kimliğini yalnızca Steam kaynağından ve sayıysa alır", async () => {
  await withIgdb(
    () => [
      {
        id: 7,
        name: "Hades",
        first_release_date: unix("2020-09-17T00:00:00Z"),
        cover: { image_id: "abc" },
        genres: [{ name: "Role-playing (RPG)" }, { name: "Yeni Tür" }],
        total_rating: 92.6,
        total_rating_count: 900,
        external_games: [
          { uid: "999", external_game_source: 5 },
          { uid: "1145360", external_game_source: 1 },
        ],
      },
      { id: 8, name: "Hades Klon", external_games: [{ uid: "abc", external_game_source: 1 }] },
    ],
    async (bodies) => {
      const [a, b] = await searchIgdb('Hades"\\');
      assertEquals(a.item.external_id, "game:7");
      assertEquals(a.item.year, 2020);
      assertEquals(a.item.poster_url, "https://images.igdb.com/igdb/image/upload/t_cover_big/abc.jpg");
      assertEquals(a.item.genres, ["Rol Yapma", "Yeni Tür"]);
      assertEquals(a.item.metadata.vote_average, 9.3);
      assertEquals(a.item.metadata.steam_appid, 1145360);
      assertEquals(a.steamAppId, 1145360);
      // Sayı olmayan Steam kimliği atılır.
      assertEquals(b.steamAppId, null);
      assertEquals(b.item.metadata.vote_average, null);
      assertEquals("steam_appid" in b.item.metadata, false);
      // Sorgu sözdizimini bozacak tırnak ve ters bölü atılır; erotik tema hariç tutulur.
      assertStringIncludes(bodies()[0], 'search "Hades";');
      assertStringIncludes(bodies()[0], "themes != (42)");
    },
  );
});

Deno.test("searchIgdb: tam eşleşen ve bilinen oyun öne çıkar", async () => {
  await withIgdb(
    () => [
      { id: 1, name: "Portal Knights", total_rating_count: 50 },
      { id: 2, name: "Portal", total_rating_count: 5000 },
    ],
    async () => {
      const res = await searchIgdb("portal");
      assertEquals(
        res.map((r) => r.item.external_id),
        ["game:2", "game:1"],
      );
    },
  );
});

Deno.test("getIgdbDetail: sanat yoksa ekran görüntüsü, kısaltma yoksa platform adı; boş sonuç null", async () => {
  await withIgdb(
    () => [
      {
        summary: "  ",
        screenshots: [{ image_id: "ss1" }],
        platforms: [{ name: "PlayStation 5", abbreviation: "PS5" }, { name: "Stadia" }],
        involved_companies: [
          { developer: false, company: { name: "Yayıncı" } },
          { developer: true, company: { name: "Stüdyo" } },
        ],
        genres: [{ name: "Shooter" }],
      },
    ],
    async () => {
      assertEquals(await getIgdbDetail(1), {
        overview: null,
        backdropUrl: "https://images.igdb.com/igdb/image/upload/t_screenshot_big/ss1.jpg",
        genres: ["Nişancı"],
        platforms: ["PS5", "Stadia"],
        developer: "Stüdyo",
        voteAverage: null,
      });
    },
  );
  await withIgdb(
    () => [],
    async () => assertEquals(await getIgdbDetail(1), null),
  );
});

Deno.test("getIgdbCompany: yayımladıklarından geliştirdikleri çıkarılır, kimlikler 300 ile sınırlı", async () => {
  const developed = Array.from({ length: 350 }, (_, i) => i + 1);
  await withIgdb(
    (_e, body) => {
      if (body.includes("description")) {
        return [{ id: 9, name: "Valve", developed, published: [1, 500], start_date: unix("1996-08-24T00:00:00Z") }];
      }
      return body.includes("500")
        ? [
            { id: 1, name: "Half-Life" },
            { id: 500, name: "Başka" },
          ]
        : [{ id: 1, name: "Half-Life" }];
    },
    async (bodies) => {
      const c = await getIgdbCompany(9);
      assertEquals(c?.founded, "1996");
      assertEquals(
        c?.developed.map((g) => g.external_id),
        ["game:1"],
      );
      assertEquals(
        c?.published.map((g) => g.external_id),
        ["game:500"],
      );
      assertStringIncludes(bodies()[1], ",300)");
      assert(!bodies()[1].includes(",301"));
    },
  );
});

Deno.test("getIgdbCompany: oyunu olmayan stüdyoda oyun sorgusu atılmaz", async () => {
  await withIgdb(
    () => [{ id: 9, name: "Boş", description: " Açıklama " }],
    async (bodies) => {
      const c = await getIgdbCompany(9);
      assertEquals(c?.description, "Açıklama");
      assertEquals(c?.developed, []);
      assertEquals(bodies().length, 1);
    },
  );
});

Deno.test("searchIgdbCompanies: az oyunu olan ya da adı eşleşmeyen stüdyolar atılır, en fazla 2", async () => {
  await withIgdb(
    () => [
      { id: 1, name: "Ubisoft Montreal", developed: [1, 2, 3, 4] },
      { id: 2, name: "Ubisoft Kiev", developed: [1, 2] },
      { id: 3, name: "Başka Şirket", developed: [1, 2, 3] },
      { id: 4, name: "Ubisoft", developed: [1, 2, 3], logo: { image_id: "lg" } },
      { id: 5, name: "Ubisoft Paris", developed: [1, 2, 3] },
    ],
    async () => {
      const res = await searchIgdbCompanies("ubisoft");
      assertEquals(
        res.map((r) => r.id),
        ["igdb:4", "igdb:1"],
      );
      assertEquals(res[0].photoUrl, "https://images.igdb.com/igdb/image/upload/t_logo_med/lg.png");
    },
  );
});

Deno.test("igdbUpcoming: çeyrek / yıl sonu tarihleri tahmini sayılır", async () => {
  await withIgdb(
    () => [
      { id: 1, name: "Kesin", first_release_date: unix("2027-05-14T00:00:00Z") },
      { id: 2, name: "Tahmini", first_release_date: unix("2027-12-31T00:00:00Z") },
    ],
    async () => {
      const [a, b] = await igdbUpcoming();
      assertEquals(a.metadata.release_date, "2027-05-14");
      assertEquals(b.metadata.release_label, "Tahmini: 2027");
      assertEquals(b.metadata.release_date, undefined);
    },
  );
});

Deno.test("igdbTrailerKey: adında trailer geçen önce, yoksa ilki, hiç yoksa null", async () => {
  await withIgdb(
    () => [
      {
        videos: [
          { video_id: "a", name: "Gameplay" },
          { video_id: "b", name: "Launch Trailer" },
        ],
      },
    ],
    async () => assertEquals(await igdbTrailerKey(1), "b"),
  );
  await withIgdb(
    () => [{ videos: [{ video_id: "a" }] }],
    async () => assertEquals(await igdbTrailerKey(1), "a"),
  );
  await withIgdb(
    () => [{}],
    async () => assertEquals(await igdbTrailerKey(1), null),
  );
});

Deno.test("igdbIdForSteam ve igdbReleaseDate", async () => {
  await withIgdb(
    () => [{ game: 42 }],
    async (bodies) => {
      assertEquals(await igdbIdForSteam(620), 42);
      assertStringIncludes(bodies()[0], 'uid = "620" & external_game_source = 1');
    },
  );
  await withIgdb(
    () => [],
    async () => assertEquals(await igdbIdForSteam(620), null),
  );
  await withIgdb(
    () => [{ first_release_date: unix("2027-03-01T00:00:00Z") }],
    async () => assertEquals(await igdbReleaseDate(1), "2027-03-01"),
  );
  await withIgdb(
    () => [{}],
    async () => assertEquals(await igdbReleaseDate(1), null),
  );
});

Deno.test("igdbDiscover: tür ve tema VEYA ile, yıl aralığı, puan eşiği, sayfa sınırı", async () => {
  await withIgdb(
    () => [],
    async (bodies) => {
      await igdbDiscover({
        genres: ["Macera", "Korku", "Bilinmeyen"],
        yearFrom: 2010,
        yearTo: 2015,
        minRating: 8,
        sort: "rating",
        page: 50,
      });
      const b = bodies()[0];
      assertStringIncludes(b, "(genres = (31) | themes = (19))");
      assertStringIncludes(b, `first_release_date >= ${Date.UTC(2010, 0, 1) / 1000}`);
      assertStringIncludes(b, `first_release_date < ${Date.UTC(2016, 0, 1) / 1000}`);
      assertStringIncludes(b, "total_rating >= 80");
      assertStringIncludes(b, "total_rating_count >= 20");
      assertStringIncludes(b, "sort total_rating desc");
      assertStringIncludes(b, "offset 380;");
    },
  );
  await withIgdb(
    () => [],
    async (bodies) => {
      await igdbDiscover({ genres: [], yearFrom: null, yearTo: null, minRating: 0, sort: "popular", page: 0 });
      assert(!bodies()[0].includes("genres ="));
      assertStringIncludes(bodies()[0], "total_rating_count >= 3");
      assertStringIncludes(bodies()[0], "sort total_rating_count desc");
      assertStringIncludes(bodies()[0], "offset 0;");
    },
  );
});

Deno.test("IGDB hata verirse durum koduyla fırlatılır", async () => {
  await withIgdb(
    () => new Response("down", { status: 500 }),
    async () => {
      await assertRejects(() => searchIgdb("x"), Error, "IGDB hatası: 500");
    },
  );
});
