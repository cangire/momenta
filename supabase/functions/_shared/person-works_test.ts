import { assert, assertEquals } from "jsr:@std/assert@1";
import { withLang } from "./i18n.ts";
import { loadPerson, PERSON_ID_RE } from "./person-works.ts";
import { stubFetch } from "./testing/fetch-stub.ts";

Deno.env.set("TWITCH_CLIENT_ID", "test-id");
Deno.env.set("TWITCH_CLIENT_SECRET", "test-secret");
Deno.env.set("TMDB_API_READ_TOKEN", "test-token");

/** fn'i verilen dildeki bir isteğin içinde çalıştırır (L() / lang() o dili döndürür). */
async function inLang<T>(l: "tr" | "en", fn: () => Promise<T>): Promise<T> {
  let out: T | undefined;
  let err: unknown;
  await withLang(async () => {
    try {
      out = await fn();
    } catch (e) {
      err = e;
    }
    return new Response();
  })(new Request("http://x/person", { headers: { "Accept-Language": l } }));
  if (err) throw err;
  return out as T;
}

// Kataloğa yazmayı taklit eder: verilen dış kimliklere media kimliği verir, kalanları "yazılamadı" sayar.
function fakeDb(known: (externalId: string) => boolean = () => true) {
  const upserts: { source: string; ids: string[] }[] = [];
  return {
    upserts,
    rpc: (_fn: string, args: { p_source: string; p_items: { external_id: string }[] }) => {
      const ids = args.p_items.map((i) => i.external_id);
      upserts.push({ source: args.p_source, ids });
      return Promise.resolve({
        data: ids.filter(known).map((e) => ({ external_id: e, media_id: `m-${e}` })),
        error: null,
      });
    },
  };
}

Deno.test("PERSON_ID_RE: yalnızca bilinen önekler ve kimlik biçimleri", () => {
  for (const ok of ["tmdb:1", "tmdbco:22", "igdb:9", "ol:OL123A", "oa:A5000", "am:42"])
    assert(PERSON_ID_RE.test(ok), ok);
  for (const bad of ["tmdb:", "igdb:x", "ol:OL123W", "oa:W1", "am:1;drop", "x:1", "tmdb:12345678901"]) {
    assert(!PERSON_ID_RE.test(bad), bad);
  }
});

Deno.test("loadPerson igdb: stüdyo, kuruluş yılı; kataloğa yazılamayan ve boş gruplar atılır", async () => {
  const stub = stubFetch((url, body) => {
    if (url.hostname === "id.twitch.tv") return { access_token: "tok", expires_in: 3600 };
    if (body.includes("description")) {
      return [{ id: 9, name: "Valve", developed: [1, 2], start_date: Date.UTC(1996, 7, 24) / 1000 }];
    }
    return [
      { id: 1, name: "Half-Life", total_rating: 90, total_rating_count: 50 },
      { id: 2, name: "Yazılamayan" },
    ];
  });
  try {
    const db = fakeDb((e) => e !== "game:2");
    // deno-lint-ignore no-explicit-any
    const p = await loadPerson(db as any, "igdb:9");
    assertEquals(db.upserts, [{ source: "igdb", ids: ["game:1", "game:2"] }]);
    assertEquals(p?.role, "Stüdyo");
    assertEquals(p?.born, "Kuruluş: 1996");
    // Yayımladığı oyun yok: grup gösterilmez.
    assertEquals(
      p?.groups.map((g) => [g.key, g.title]),
      [["developed", "Geliştirdiği"]],
    );
    assertEquals(p?.groups[0].items, [
      {
        id: "m-game:1",
        type: "game",
        title: "Half-Life",
        originalTitle: null,
        year: null,
        posterUrl: null,
        genres: [],
        voteAverage: 9,
        voteCount: 50,
        credit: null,
      },
    ]);
  } finally {
    stub.restore();
  }
});

Deno.test("loadPerson igdb: stüdyo bulunamazsa null ve kataloğa yazılmaz", async () => {
  const stub = stubFetch((url) => (url.hostname === "id.twitch.tv" ? { access_token: "tok", expires_in: 3600 } : []));
  try {
    const db = fakeDb();
    // deno-lint-ignore no-explicit-any
    assertEquals(await loadPerson(db as any, "igdb:404"), null);
    assertEquals(db.upserts, []);
  } finally {
    stub.restore();
  }
});

Deno.test("loadPerson oa: akademisyen satırı kurum, yayın ve atıf sayısıyla", async () => {
  const stub = stubFetch((url) =>
    url.pathname === "/works"
      ? {
          results: [
            {
              id: "https://openalex.org/W1",
              display_name: "Makale",
              cited_by_count: 1200,
              authorships: [],
              primary_topic: null,
            },
          ],
        }
      : {
          display_name: "Ali",
          works_count: 40,
          cited_by_count: 12345,
          last_known_institutions: [{ display_name: "ODTÜ" }],
        },
  );
  try {
    const db = fakeDb();
    // deno-lint-ignore no-explicit-any
    const p = await loadPerson(db as any, "oa:A2");
    assertEquals(db.upserts[0].source, "openalex");
    assertEquals(p?.born, "ODTÜ · 40 yayın · 12.345 atıf");
    assertEquals(p?.groups[0].title, "En çok atıf alan yayınlar");
    assertEquals(p?.groups[0].items[0].voteCount, 1200);
  } finally {
    stub.restore();
  }
});

Deno.test("loadPerson igdb İngilizce: rol, kuruluş ve grup başlıkları çevrilir, anahtar aynı kalır", async () => {
  const stub = stubFetch((url, body) => {
    if (url.hostname === "id.twitch.tv") return { access_token: "tok", expires_in: 3600 };
    if (body.includes("description")) {
      return [{ id: 9, name: "Valve", developed: [1], published: [2], start_date: Date.UTC(1996, 7, 24) / 1000 }];
    }
    return body.includes("(1)") ? [{ id: 1, name: "Half-Life" }] : [{ id: 2, name: "Başka" }];
  });
  try {
    // deno-lint-ignore no-explicit-any
    const p = await inLang("en", () => loadPerson(fakeDb() as any, "igdb:9"));
    assertEquals(p?.role, "Studio");
    assertEquals(p?.born, "Founded: 1996");
    assertEquals(
      p?.groups.map((g) => [g.key, g.title]),
      [
        ["developed", "Developed"],
        ["published", "Published"],
      ],
    );
  } finally {
    stub.restore();
  }
});

Deno.test("loadPerson oa İngilizce: sayı biçimi ve yayın / atıf sözcükleri", async () => {
  const stub = stubFetch((url) =>
    url.pathname === "/works"
      ? { results: [] }
      : { display_name: "Ali", works_count: 40, cited_by_count: 12345, last_known_institutions: [] },
  );
  try {
    // deno-lint-ignore no-explicit-any
    const p = await inLang("en", () => loadPerson(fakeDb() as any, "oa:A2"));
    assertEquals(p?.role, "Scholar");
    assertEquals(p?.born, "40 works · 12,345 citations");
    assertEquals(p?.groups[0].key, "topCited");
    assertEquals(p?.groups[0].title, "Most cited works");
  } finally {
    stub.restore();
  }
});

Deno.test("loadPerson tmdb: en bilinen alan öne gelir (dilden bağımsız), görevler çevrilir", async () => {
  const credit = (id: number, p: Record<string, unknown>) => ({
    id,
    media_type: "movie",
    title: `Film ${id}`,
    genre_ids: [],
    vote_count: 10,
    ...p,
  });
  const stub = stubFetch(() => ({
    name: "Greta",
    biography: "Bio",
    known_for_department: "Acting",
    combined_credits: {
      cast: [credit(1, { character: "Rol" })],
      crew: [credit(2, { job: "Director" }), credit(3, { job: "Executive Producer" })],
    },
  }));
  try {
    for (const [l, role, titles, exec] of [
      ["tr", "Oyuncu", ["Oyuncu", "Yönetmen", "Yapımcı"], "Yönetici yapımcı"],
      ["en", "Actor", ["Actor", "Director", "Producer"], "Executive producer"],
    ] as const) {
      // deno-lint-ignore no-explicit-any
      const p = await inLang(l, () => loadPerson(fakeDb() as any, "tmdb:1"));
      assertEquals(p?.role, role);
      assertEquals(
        p?.groups.map((g) => g.title),
        [...titles],
      );
      assertEquals(
        p?.groups.map((g) => g.key),
        ["Acting", "Directing", "Production"],
      );
      assertEquals(p?.groups[2].items[0].credit, exec);
    }
  } finally {
    stub.restore();
  }
});
