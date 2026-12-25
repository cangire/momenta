import { assertEquals, assertRejects } from "jsr:@std/assert@1";
import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { searchArtists, searchMusic } from "./applemusic.ts";
import { searchAudiobooks } from "./itunes.ts";
import { cachedSearch, ITUNES_PAUSE_MS, ItunesPausedError, itunesSearch, resetItunesGate } from "./itunes-gate.ts";

type Row = { key: string; payload: unknown; updated_at: string };
function fakeDb() {
  const rows = new Map<string, Row>();
  const rpc: unknown[] = [];
  const db = {
    from: () => ({
      select: () => ({
        eq: (_: string, key: string) => ({ maybeSingle: () => Promise.resolve({ data: rows.get(key) ?? null }) }),
      }),
      upsert: (r: Row) => {
        rows.set(r.key, r);
        return Promise.resolve({});
      },
    }),
    rpc: (name: string, args: unknown) => {
      rpc.push([name, args]);
      return Promise.resolve({});
    },
  } as unknown as SupabaseClient;
  return { db, rows, rpc };
}

/** Sahte iTunes: istenen adresleri kaydeder. */
async function withFetch(status: number, results: unknown[], run: (urls: string[]) => Promise<void>) {
  const real = globalThis.fetch;
  const urls: string[] = [];
  globalThis.fetch = ((u: string | URL | Request) => {
    urls.push(String(u));
    return Promise.resolve(new Response(JSON.stringify({ results }), { status }));
  }) as typeof fetch;
  resetItunesGate();
  try {
    await run(urls);
  } finally {
    globalThis.fetch = real;
    resetItunesGate();
  }
}

Deno.test("403 gelince aramalar bir dakika gönderilmez; başka örnek de veritabanından öğrenir", async () => {
  const { db, rows, rpc } = fakeDb();
  await withFetch(403, [], async (urls) => {
    await assertRejects(() => itunesSearch(db, "https://itunes.apple.com/a"), Error, "403");
    await assertRejects(() => itunesSearch(db, "https://itunes.apple.com/b"), ItunesPausedError);
    assertEquals(urls.length, 1);
    assertEquals(rpc, [["record_provider_failure", { p_provider: "itunes", p_status: 429 }]]);

    resetItunesGate(); // yeni fonksiyon örneği
    await assertRejects(() => itunesSearch(db, "https://itunes.apple.com/c"), ItunesPausedError);
    assertEquals(urls.length, 1);

    resetItunesGate(); // süre doldu
    rows.get("itunes:pause")!.updated_at = new Date(Date.now() - ITUNES_PAUSE_MS - 1000).toISOString();
    await assertRejects(() => itunesSearch(db, "https://itunes.apple.com/d"), Error, "403");
    assertEquals(urls.length, 2);
  });
});

Deno.test("cachedSearch: taze kayıt, eşzamanlı istek ve hata hâlinde eski kayıt", async () => {
  resetItunesGate();
  const { db, rows } = fakeDb();
  let calls = 0;
  const load = () => Promise.resolve(++calls);
  assertEquals(await Promise.all([cachedSearch(db, "k", 60_000, load), cachedSearch(db, "k", 60_000, load)]), [1, 1]);
  assertEquals(await cachedSearch(db, "k", 60_000, load), 1);
  assertEquals(calls, 1);
  rows.get("k")!.updated_at = new Date(0).toISOString();
  assertEquals(await cachedSearch(db, "k", 60_000, () => Promise.reject(new Error("yok"))), 1);
  await assertRejects(() => cachedSearch(db, "bos", 60_000, () => Promise.reject(new Error("yok"))), Error, "yok");
});

Deno.test("müzik ve sanatçı araması tek istek; türler ayrılır", async () => {
  const { db } = fakeDb();
  const results = [
    { wrapperType: "artist", artistId: 1, artistName: "Radiohead", primaryGenreName: "Alternative" },
    {
      wrapperType: "track",
      kind: "song",
      trackId: 2,
      trackName: "Creep",
      artistId: 1,
      artistName: "Radiohead",
      collectionId: 3,
      collectionName: "Pablo Honey",
    },
    { wrapperType: "collection", collectionId: 4, collectionName: "OK Computer", artistId: 1, artistName: "Radiohead" },
  ];
  await withFetch(200, results, async (urls) => {
    const [music, artists] = await Promise.all([searchMusic(db, "radiohead"), searchArtists(db, "radiohead")]);
    assertEquals(urls.length, 1);
    assertEquals(artists.map((a) => a.id), ["am:1"]);
    assertEquals(music.map((m) => m.item.title).sort(), ["Creep", "OK Computer", "Pablo Honey"]);
  });
});

Deno.test("sesli kitap: boş olan Türkiye mağazasına istek gitmez", async () => {
  await withFetch(200, [], async (urls) => {
    await searchAudiobooks(fakeDb().db, "dune");
    assertEquals(urls.map((u) => new URL(u).searchParams.get("country")), ["us"]);
  });
});
