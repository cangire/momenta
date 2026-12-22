import { assert, assertEquals } from "jsr:@std/assert@1";

import { withLang } from "./i18n.ts";
import {
  cleanTitle,
  groupWorks,
  isbndbEnabled,
  isbndbItem,
  matchWorks,
  pickCover,
  searchIsbndb,
  surnameKey,
  type IsbndbBook,
} from "./isbndb.ts";
import { stubFetch } from "./testing/fetch-stub.ts";
import type { CatalogItem } from "./tmdb.ts";

let n = 0;
const book = (title: string, author: string, extra: Partial<IsbndbBook> = {}): IsbndbBook => ({
  title,
  authors: [author],
  language: "tur",
  isbn13: `978${String(++n).padStart(10, "0")}`,
  image: `https://images.isbndb.com/covers/${n}.jpg`,
  ...extra,
});
const titles = (books: IsbndbBook[], q: string) => groupWorks(books, q).map((w) => w.title);

Deno.test("baskı eki ve tür adı kitabın adından ayrılır", () => {
  assertEquals(cleanTitle("Yırtıcı kuşlar zamanı: roman"), "Yırtıcı kuşlar zamanı");
  assertEquals(cleanTitle("Suç ve Ceza Ciltli"), "Suç ve Ceza");
  assertEquals(cleanTitle("Kavim (Midi Boy) (Turkish Edition)"), "Kavim");
  assertEquals(cleanTitle("Dune: Çöl Gezegeni"), "Dune: Çöl Gezegeni");
});

Deno.test("yazar soyadı farklı yazımlarda aynı", () => {
  const keys = ["Fyodor Dostoyevski", "Fjodor Dostojevskij", "Dostoevsky, Fyodor"].map(surnameKey);
  assertEquals(keys, ["dosto", "dosto", "dosto"]);
});

Deno.test("aynı kitabın baskıları tek eser: Türkçe harfli ad, en eski yıl, yeni baskının kapağı önde", () => {
  const [w, ...rest] = groupWorks(
    [
      book("SUÇ VE CEZA", "Fyodor Dostoyevski", { date_published: "2010" }),
      book("Suc ve Ceza", "Fyodor Mihaylovic Dostoyevski", {
        date_published: "2023-07",
        image: "https://images.isbndb.com/covers/yeni.jpg",
      }),
      book("Suç ve ceza", "Fyodor Dostoyevsky", { date_published: "1989" }),
    ],
    "suç ve ceza",
  );
  assertEquals(rest, []);
  assertEquals([w.title, w.year, w.editions], ["Suç ve ceza", 1989, 3]);
  assertEquals(w.covers[0], "https://images.isbndb.com/covers/yeni.jpg");
});

Deno.test("alt başlık yalnızca kısa adla kayıt varsa atılır", () => {
  const long = book("Atomik alışkanlıklar: küçük değişiklikler", "James Clear");
  assertEquals(titles([long], "atomik alışkanlıklar"), ["Atomik alışkanlıklar: küçük değişiklikler"]);
  assertEquals(titles([long, book("Atomik Alışkanlıklar", "James Clear")], "atomik alışkanlıklar"), [
    "Atomik alışkanlıklar",
  ]);
  // "Bir roman" gibi adlar sondaki sözcüğü kaybetmez.
  assertEquals(titles([book("Son Roman", "Ayşe Yılmaz")], "son roman"), ["Son Roman"]);
});

Deno.test("yazarsız, yabancı dilde, boyama kitabı, set ve alakasız kayıt alınmaz", () => {
  const q = "harry potter";
  assertEquals(
    titles(
      [
        book("Harry Potter ve Sırlar Odası", "J. K. Rowling"),
        book("Harry Potter Boyama Kitabı", "Kolektif"),
        book("Harry Potter Seti - 7 Kitap Kutulu", "J. K. Rowling"),
        book("Harry Potter", "J. K. Rowling", { language: "eng" }),
        { ...book("Harry Potter", "x"), authors: null },
        book("Büyücülük Tarihi", "Ali Veli"),
      ],
      q,
    ),
    ["Harry Potter ve Sırlar Odası"],
  );
});

Deno.test("çok uzun alt başlık atılır; yazarı belirsiz kayıt ve cilt takımı alınmaz", () => {
  const long = `Atomik alışkanlıklar: ${"küçük değişiklikler, büyük sonuçlar ".repeat(3)}`;
  assertEquals(titles([book(long, "James Clear")], "atomik alışkanlıklar"), ["Atomik alışkanlıklar"]);
  assertEquals(
    titles([book("Sefiller", "unknown author"), book("Sefiller 2 Cilt Takım", "Victor Hugo")], "sefiller"),
    [],
  );
  assertEquals(cleanTitle("Kar Kokusu - 25 Yaşında Numaralı Özel Baskı"), "Kar Kokusu");
});

Deno.test("Türkçe harfsiz arama da eşleşir", () => {
  assertEquals(titles([book("Yırtıcı Kuşlar Zamanı", "Ahmet Ümit")], "yirtici kuslar zamani"), [
    "Yırtıcı Kuşlar Zamanı",
  ]);
});

Deno.test("'kapak yok' görseli atlanır, gerçek kapağı olan baskı seçilir", async () => {
  const size: Record<string, string> = { "/a.jpg": "3531", "/b.jpg": "8841", "/c.jpg": "26393" };
  const stub = stubFetch((u) => new Response(null, { headers: { "content-length": size[u.pathname] ?? "0" } }));
  try {
    const u = (x: string) => `https://images.isbndb.com/${x}.jpg`;
    assertEquals(await pickCover([u("a"), u("b"), u("c")]), u("c"));
    assertEquals(await pickCover([u("a")]), null);
    assertEquals(await pickCover([]), null);
  } finally {
    stub.restore();
  }
});

Deno.test("katalogdaki kitap kendi kaydıyla kalır, kapağı değişir; kalanı yeni kitaptır", () => {
  const works = groupWorks(
    [book("Suç ve Ceza", "F. Dostoyevski"), book("Suç ve Ceza Üzerine", "Ali Veli")],
    "suç ve ceza",
  );
  works.forEach((w) => (w.cover = "https://images.isbndb.com/x.jpg"));
  const ol = {
    item: {
      external_id: "book:OL1W",
      type: "book",
      title: "Suc ve Ceza",
      original_title: "Fyodor Dostoyevsky",
      year: null,
      poster_url: "https://covers.openlibrary.org/b/id/1-L.jpg",
      genres: [],
      metadata: { authors: ["Fyodor Dostoyevsky"] },
    } as CatalogItem,
    score: 1,
  };
  const { matched, rest } = matchWorks(works, [ol]);
  assertEquals([matched.length, rest.map((w) => w.title)], [1, ["Suç ve Ceza Üzerine"]]);
  assertEquals(ol.item.poster_url, "https://images.isbndb.com/x.jpg");
  assert(ol.score > 1);
  // Silinebilsin diye her alan işaretli.
  assertEquals(isbndbItem(rest[0]).metadata.isbndb_only, true);
});

type Row = { works: unknown; fetched_at: string } | null;
function fakeDb(opts: { hit?: Row; allowed?: boolean } = {}) {
  const claims: number[] = [];
  const saved: { query: string }[] = [];
  const db = {
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: opts.hit ?? null }) }) }),
      upsert: (r: { query: string }) => (saved.push(r), Promise.resolve({ error: null })),
    }),
    rpc: (_: string, a: { p_results: number }) => (
      claims.push(a.p_results),
      Promise.resolve({ data: opts.allowed ?? true })
    ),
  };
  // deno-lint-ignore no-explicit-any
  return { db: db as any, claims, saved };
}
/** İstek dilinde çalıştırır. */
const inLang = async <T>(l: string, fn: () => Promise<T>): Promise<T> => {
  let out!: T;
  await withLang(async () => {
    out = await fn();
    return new Response();
  })(new Request("http://x", { headers: { "Accept-Language": l } }));
  return out;
};

Deno.test("arama: yalnızca Türkçe arayüzde ve anahtar varken", async () => {
  Deno.env.delete("ISBNDB_API_KEY");
  assertEquals(await inLang("tr", () => Promise.resolve(isbndbEnabled("suç ve ceza"))), false);
  Deno.env.set("ISBNDB_API_KEY", "test");
  assertEquals(await inLang("tr", () => Promise.resolve(isbndbEnabled("suç ve ceza"))), true);
  assertEquals(await inLang("tr", () => Promise.resolve(isbndbEnabled("suç"))), false);
  assertEquals(await inLang("en", () => Promise.resolve(isbndbEnabled("suç ve ceza"))), false);
});

Deno.test("arama: hak ayrılır, dönmeyen sonuç iade edilir, sonuç önbelleğe yazılır", async () => {
  Deno.env.set("ISBNDB_API_KEY", "test");
  const stub = stubFetch((u) =>
    u.hostname === "api2.isbndb.com"
      ? { books: [book("Demir Alev", "Rebecca Yarros")] }
      : new Response(null, { headers: { "content-length": "30000" } }),
  );
  const f = fakeDb();
  try {
    const works = await inLang("tr", () => searchIsbndb(f.db, "Demir Alev"));
    assertEquals([works[0].title, !!works[0].cover], ["Demir Alev", true]);
    assertEquals(f.claims, [20, -19]);
    assertEquals(f.saved[0].query, "demir alev");
    assertEquals(stub.calls[0].url.searchParams.get("language"), "tr");
  } finally {
    stub.restore();
  }
});

Deno.test("arama: önbellekte varsa ya da hak bittiyse istek gitmez; 429 önbelleğe yazılmaz", async () => {
  Deno.env.set("ISBNDB_API_KEY", "test");
  const stub = stubFetch(() => new Response("{}", { status: 429 }));
  try {
    const cached = fakeDb({ hit: { works: [{ title: "x" }], fetched_at: new Date().toISOString() } });
    assertEquals((await inLang("tr", () => searchIsbndb(cached.db, "demir alev"))).length, 1);
    const empty = fakeDb({ allowed: false });
    assertEquals(await inLang("tr", () => searchIsbndb(empty.db, "demir alev")), []);
    assertEquals(stub.calls.length, 0);
    const limited = fakeDb();
    assertEquals(await inLang("tr", () => searchIsbndb(limited.db, "demir alev")), []);
    assertEquals([stub.calls.length, limited.saved.length], [1, 0]);
  } finally {
    stub.restore();
  }
});
