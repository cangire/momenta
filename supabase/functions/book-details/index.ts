// Kitaplarda eksik tür ve puan (pg_cron, her gece 08:25 TR): Open Library eser konularından tür, eser puanından puan.
// Yalnızca eksik alan yazılır. Her kitap 60 günde bir denenir; önce kütüphanelerde olanlar.
// Open Library tanıtıcı User-Agent ile saniyede birkaç isteğe izin veriyor: 2'li gruplar, aralıklı.
// Ayrıca baskı dili olmayan eski kayıtlara dil + baskı sayısı yazılır (arama dil filtresi), 40'lık toplu isteklerle.
// {"step":"apple"} (08:45 TR): Open Library'den tür / kapak gelmeyen kitaplar Apple Books'ta aranır (gecede 15,
// istekler arası 3 sn; iTunes dakikada ~20 istek istiyor).
// {"step":"isbndb-exit"} (zamanlanmaz, elle): ISBNdb aboneliği bitince, isbndb_purge()'den önce. Yalnızca ISBNdb'den
// bilinen kitaplar ISBN'le Open Library'de aranır; bulunanın bilgisi oraya geçer. `next` dönerse {"after": next} ile sürer.

import { adminClient, internalOnly, json } from "../_shared/http.ts";
import { withLang } from "../_shared/i18n.ts";
import { findAppleBook } from "../_shared/applebooks.ts";
import { findOpenLibraryByIsbn, getWorkEnrichment, getWorkLanguages } from "../_shared/openlibrary.ts";
import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";

const BATCH = 80;
const PARALLEL = 2;
const GAP_MS = 700;

Deno.serve(
  withLang(async (req) => {
    const db = adminClient();
    const denied = await internalOnly(req, db);
    if (denied) return denied;
    const body = (await req.json().catch(() => ({}))) as { step?: string; after?: string };
    if (body.step === "apple") return json(await appleStep(db));
    if (body.step === "isbndb-exit") return json(await isbndbExitStep(db, body.after ?? null));

    const { data, error } = await db.rpc("books_needing_ol_info", { p_limit: BATCH });
    if (error) {
      console.error(error);
      return json({ error: error.message }, 500);
    }
    const rows = (data as { id: string; ol_work_id: string }[]) ?? [];
    let genres = 0;
    let ratings = 0;
    for (let i = 0; i < rows.length; i += PARALLEL) {
      await Promise.all(
        rows.slice(i, i + PARALLEL).map(async (r) => {
          const info = await getWorkEnrichment(r.ol_work_id).catch(() => null);
          await db.rpc("set_book_ol_info", {
            p_id: r.id,
            p_genres: info?.genres ?? [],
            p_vote_average: info?.voteAverage ?? null,
            p_vote_count: info?.voteCount ?? 0,
          });
          if (info?.genres.length) genres++;
          if (info?.voteAverage) ratings++;
        }),
      );
      await new Promise((res) => setTimeout(res, GAP_MS));
    }
    const languages = await backfillLanguages(db).catch((e) => {
      console.error(e);
      return 0;
    });
    return json({ checked: rows.length, genres, ratings, languages });
  }),
);

const LANG_BATCH = 40;
const LANG_ROUNDS = 10;

/** Dil bilgisi olmayan kitaplar (gecede en fazla 400): Open Library'den toplu sorgu, sonuç katalog kaydına. */
async function backfillLanguages(db: SupabaseClient): Promise<number> {
  const { data, error } = await db.rpc("books_needing_languages", { p_limit: LANG_BATCH * LANG_ROUNDS });
  if (error) throw error;
  const rows = (data as { id: string; ol_work_id: string }[]) ?? [];
  let written = 0;
  for (let i = 0; i < rows.length; i += LANG_BATCH) {
    const batch = rows.slice(i, i + LANG_BATCH);
    const found = await getWorkLanguages(batch.map((r) => r.ol_work_id));
    const items = batch.map((r) => {
      const hit = found.get(r.ol_work_id);
      return { id: r.id, languages: hit?.languages ?? [], edition_count: hit?.editions ?? 0 };
    });
    const { data: n, error: e } = await db.rpc("set_book_languages", { p_items: items });
    if (e) throw e;
    written += (n as number) ?? 0;
    await new Promise((res) => setTimeout(res, GAP_MS));
  }
  return written;
}

const EXIT_BATCH = 60;

async function isbndbExitStep(db: SupabaseClient, after: string | null) {
  const { data, error } = await db.rpc("isbndb_only_books", { p_limit: EXIT_BATCH, p_after: after });
  if (error) throw error;
  const rows = (data as { id: string; isbn: string }[]) ?? [];
  let adopted = 0;
  for (const r of rows) {
    const item = await findOpenLibraryByIsbn(r.isbn).catch(() => null);
    if (item) {
      const { data: ok, error: e } = await db.rpc("isbndb_adopt", { p_id: r.id, p_ol_external_id: item.external_id });
      if (e) throw e;
      if (ok) {
        const { error: e2 } = await db.rpc("upsert_media_batch", { p_source: "openlibrary", p_items: [item] });
        if (e2) throw e2;
        adopted++;
      }
    }
    await new Promise((res) => setTimeout(res, GAP_MS));
  }
  return {
    step: "isbndb-exit",
    checked: rows.length,
    adopted,
    next: rows.length === EXIT_BATCH ? rows[rows.length - 1].id : null,
  };
}

const APPLE_BATCH = 15;
const APPLE_GAP_MS = 3000;

/** Open Library'den tür / kapak gelmeyen kitaplar: Apple Books'tan yalnızca eksik alan. */
async function appleStep(db: SupabaseClient) {
  const { data, error } = await db.rpc("books_needing_apple_info", { p_limit: APPLE_BATCH });
  if (error) throw error;
  const rows = (data as { id: string; title: string; author: string | null }[]) ?? [];
  const pause = () => new Promise<void>((res) => setTimeout(res, APPLE_GAP_MS));
  let found = 0;
  for (const r of rows) {
    let info = null;
    try {
      info = await findAppleBook(r.title, r.author, pause);
    } catch (e) {
      // Hız sınırı / ağ hatası: bu gece burada bırak, kalanlar yarın (denenmemiş sayılır).
      console.error(e);
      break;
    }
    await db.rpc("set_book_apple_info", { p_id: r.id, p_genres: info?.genres ?? [], p_poster: info?.poster ?? null });
    if (info) found++;
    await pause();
  }
  return { step: "apple", checked: rows.length, found };
}
