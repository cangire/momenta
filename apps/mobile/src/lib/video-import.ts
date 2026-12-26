import type { LibraryStatus, SearchResult } from "@momenta/shared";
import { gunzipSync, strFromU8, unzipSync } from "fflate";
import { Platform } from "react-native";

import { t } from "@/lib/i18n";
import { importLibraryEntries } from "@/lib/library";
import { supabase } from "@/lib/supabase";

// Film / dizi / anime içe aktarma: Netflix izleme geçmişi (CSV), Letterboxd dışa aktarması (zip),
// IMDb puanlar / izleme listesi (CSV), MyAnimeList dışa aktarması (xml / xml.gz) ve AniList kullanıcı adı.
// Kitaplar: Goodreads ve StoryGraph dışa aktarması (CSV).
// Dosyalar telefonda okunur; sunucuya yalnızca ad, yıl ve kimlikler gider.

export type VideoSource =
  "netflix" | "prime" | "letterboxd" | "imdb" | "anilist" | "mal" | "goodreads" | "storygraph" | "paste";

export interface ImportEntry {
  title: string;
  year: number | null;
  kind: "movie" | "tv" | "any";
  imdbId?: string;
  malId?: number;
  /** Kitap satırı: yazar ve ISBN'le aranır. */
  book?: { author: string | null; isbn: string | null };
  status: LibraryStatus;
  rating: number | null;
  /** Dosyadaki bitirme tarihi ("2024-05-31"); yoksa yıl özetinde sayılmaz. */
  finishedOn?: string | null;
}

export interface MatchedEntry {
  media: SearchResult;
  status: LibraryStatus;
  rating: number | null;
  finishedOn?: string | null;
}

export const MAX_ENTRIES = 600;
/** Kitap aktarmasında daha yüksek: ISBN'ler tek istekte toplu eşleşiyor. */
export const MAX_BOOKS = 1000;

export const isBookSource = (s: VideoSource) => s === "goodreads" || s === "storygraph";
export const maxEntries = (s: VideoSource) => (isBookSource(s) ? MAX_BOOKS : MAX_ENTRIES);

// ---------------------------------------------------------------- yardımcılar

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      if (row.some((x) => x !== "")) rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x !== "")) rows.push(row);
  return rows;
}

/** Başlık satırına göre nesne listesi. */
function csvObjects(text: string): Record<string, string>[] {
  const rows = parseCsv(text.replace(/^﻿/, ""));
  if (rows.length < 2) return [];
  const head = rows[0].map((h) => h.trim());
  return rows.slice(1).map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? "").trim()])));
}

const yearOf = (v: string | undefined) => (v && /^\d{4}/.test(v) ? Number(v.slice(0, 4)) : null);

/** "2024-05-31" ya da "2024/05/31" ile başlayan tarih; "0000-00-00" gibi boş değerler null. */
const dayOf = (v: string | undefined) => {
  const m = v?.match(/^((?:19|20)\d\d)[-/](0[1-9]|1[0-2])[-/](0[1-9]|[12]\d|3[01])/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
};
/** İkisinden sonraki gün ("2024-05-31" yazımında sıralama = alfabe). */
const later = (a?: string | null, b?: string | null) => (a && b ? (a > b ? a : b) : (a ?? b ?? null));

async function readBytes(asset: { uri: string; file?: File }): Promise<Uint8Array> {
  if (Platform.OS === "web" && asset.file) return new Uint8Array(await asset.file.arrayBuffer());
  const { File: FsFile } = await import("expo-file-system");
  return new FsFile(asset.uri).bytes();
}

// ---------------------------------------------------------------- Netflix

/** "Dizi: 2. Sezon: Bölüm adı" gibi satırlarda sezon / bölüm işaretleri. */
const SEASON =
  /^(season|sezon|part|kısım|limited series|mini ?dizi|miniseries|volume|cilt|chapter|bölüm|episode|\d+\.\s*(sezon|kısım|bölüm))\b/i;

/** Netflix tarihleri hesabın diline göre: "11/27/26" (ay/gün/yıl) ya da "27.11.2026" (gün.ay.yıl). */
function netflixDate(v: string): number {
  const us = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  const eu = v.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2,4})$/);
  const m = us ? [us[3], us[1], us[2]] : eu ? [eu[3], eu[2], eu[1]] : null;
  if (!m) return Date.parse(v) || 0;
  const year = m[0].length === 2 ? 2000 + Number(m[0]) : Number(m[0]);
  return Date.UTC(year, Number(m[1]) - 1, Number(m[2]));
}

/**
 * "Dizi: 2. Sezon: Bölüm" ya da "Dizi - Season 1 - Bölüm" gibi satırlardan dizi adını çıkarır.
 * Sezon / bölüm işareti yoksa ve 3+ parça varsa da dizidir; "Mission: Impossible" gibi 2 parçalılar film sayılır.
 */
function splitSeries(raw: string): { title: string; series: boolean } {
  const parts = raw.split(/: | - | – /);
  const seasonAt = parts.findIndex((p, i) => i > 0 && (SEASON.test(p) || /^s\d+\s*e\d+/i.test(p)));
  const series = seasonAt > 0 || parts.length >= 3;
  if (!series) return { title: raw, series: false };
  const sep = raw.includes(": ") ? ": " : " - ";
  return { title: parts.slice(0, seasonAt > 0 ? seasonAt : 1).join(sep), series: true };
}

/** İzleme geçmişi satırlarını içerik başına teke indirir; son 60 günde izlenen diziler "izliyorum". */
function collapseHistory(rows: { raw: string; date: number }[]): ImportEntry[] {
  const byTitle = new Map<string, ImportEntry & { last: number }>();
  for (const { raw, date } of rows) {
    if (!raw) continue;
    const { title, series } = splitSeries(raw);
    const key = title.toLocaleLowerCase("tr");
    const prev = byTitle.get(key);
    if (!prev || date > prev.last) {
      byTitle.set(key, {
        title,
        year: null,
        kind: series ? "tv" : "any",
        status: "completed",
        rating: null,
        last: date,
      });
    }
  }
  const recent = Date.now() - 60 * 86400_000;
  return [...byTitle.values()].map(({ last, ...e }) => ({
    ...e,
    status: e.kind === "tv" && last > recent ? "in_progress" : "completed",
    finishedOn: last > 0 ? new Date(last).toISOString().slice(0, 10) : null,
  }));
}

function readNetflix(text: string): ImportEntry[] {
  return collapseHistory(
    csvObjects(text).map((r) => ({
      raw: r.Title ?? r["Başlık"] ?? Object.values(r)[0] ?? "",
      date: netflixDate(r.Date ?? r["Tarih"] ?? ""),
    })),
  );
}

// ---------------------------------------------------------------- Prime Video

/** Amazon veri talebindeki Prime Video izleme geçmişi; sütun adları değişebildiği için başlıklardan bulunur. */
function readPrime(text: string): ImportEntry[] {
  const rows = csvObjects(text);
  if (rows.length === 0) return [];
  const keys = Object.keys(rows[0]);
  const titleKey =
    keys.find((k) => /^title$/i.test(k)) ??
    keys.find((k) => /title/i.test(k) && !/id|asin|type/i.test(k)) ??
    keys.find((k) => /name/i.test(k));
  const dateKey = keys.find((k) => /(date|time)/i.test(k));
  if (!titleKey) return [];
  return collapseHistory(rows.map((r) => ({ raw: r[titleKey], date: dateKey ? Date.parse(r[dateKey]) || 0 : 0 })));
}

// ---------------------------------------------------------------- Listeden yapıştır

/** Alt alta yazılmış adlar: madde işaretleri ve numaralar atılır, sondaki yıl ayrılır. */
export function parsePastedList(text: string, status: LibraryStatus): ImportEntry[] {
  const seen = new Set<string>();
  const out: ImportEntry[] = [];
  for (const line of text.split(/\r?\n/)) {
    let t = line.trim().replace(/^([-•*·]|\d+[.)])\s+/, "");
    if (t.length < 2) continue;
    const y = t.match(/\s*[([]?((?:19|20)\d{2})[)\]]?\s*$/);
    const year = y ? Number(y[1]) : null;
    if (y) t = t.slice(0, y.index).trim();
    // "Breaking Bad S01E02" gibi ayırıcısız bölüm kodu: diziye çevir.
    const episode = t.match(/\s+s\d{1,2}\s*e\d{1,3}\b.*$/i);
    if (episode) t = t.slice(0, episode.index).trim();
    const split = splitSeries(t);
    const title = split.title;
    const series = split.series || !!episode;
    const key = `${title.toLocaleLowerCase("tr")}|${year ?? ""}`;
    if (!title || seen.has(key)) continue;
    seen.add(key);
    out.push({ title, year, kind: series ? "tv" : "any", status, rating: null });
  }
  return out.slice(0, MAX_ENTRIES);
}

// ---------------------------------------------------------------- Letterboxd

function readLetterboxd(files: Record<string, string>): ImportEntry[] {
  const key = (name: string, year: string) => `${name.toLocaleLowerCase("tr")}|${year}`;
  const out = new Map<string, ImportEntry>();
  const find = (name: string) => Object.entries(files).find(([f]) => f.split("/").pop()?.toLowerCase() === name)?.[1];
  for (const r of csvObjects(find("watchlist.csv") ?? "")) {
    if (r.Name)
      out.set(key(r.Name, r.Year), {
        title: r.Name,
        year: yearOf(r.Year),
        kind: "movie",
        status: "planned",
        rating: null,
      });
  }
  for (const name of ["watched.csv", "diary.csv"]) {
    for (const r of csvObjects(find(name) ?? "")) {
      if (!r.Name) continue;
      const prev = out.get(key(r.Name, r.Year));
      out.set(key(r.Name, r.Year), {
        title: r.Name,
        year: yearOf(r.Year),
        kind: "movie",
        status: "completed",
        rating: prev?.status === "completed" ? prev.rating : null,
        // watched.csv'deki tarih işaretlendiği gün; izlendiği gün yalnızca günlükte.
        finishedOn: later(prev?.finishedOn, dayOf(r["Watched Date"])),
      });
    }
  }
  for (const r of csvObjects(find("ratings.csv") ?? "")) {
    if (!r.Name || !r.Rating) continue;
    const rating = Math.max(1, Math.min(10, Math.round(Number(r.Rating) * 2)));
    const finishedOn = out.get(key(r.Name, r.Year))?.finishedOn ?? null;
    out.set(key(r.Name, r.Year), {
      title: r.Name,
      year: yearOf(r.Year),
      kind: "movie",
      status: "completed",
      rating,
      finishedOn,
    });
  }
  return [...out.values()];
}

// ---------------------------------------------------------------- IMDb

function readImdb(text: string): ImportEntry[] {
  const rows = csvObjects(text);
  return rows
    .filter((r) => r.Const && r.Title)
    .map((r) => {
      const type = (r["Title Type"] ?? "").toLowerCase();
      const rated = !!r["Your Rating"];
      return {
        title: r["Original Title"] || r.Title,
        year: yearOf(r.Year),
        kind:
          type.includes("series") || type.includes("episode")
            ? ("tv" as const)
            : type
              ? ("movie" as const)
              : ("any" as const),
        imdbId: r.Const,
        // Puan dosyası → izledim + puan; izleme listesi → izleyeceğim.
        status: rated ? ("completed" as const) : ("planned" as const),
        rating: rated ? Math.max(1, Math.min(10, Math.round(Number(r["Your Rating"])))) : null,
        finishedOn: rated ? dayOf(r["Date Rated"]) : null,
      };
    });
}

// ---------------------------------------------------------------- MyAnimeList

const MAL_STATUS: Record<string, LibraryStatus> = {
  completed: "completed",
  watching: "in_progress",
  "on-hold": "in_progress",
  "plan to watch": "planned",
  dropped: "dropped",
};

function readMal(xml: string): ImportEntry[] {
  const tag = (s: string, name: string) =>
    s.match(new RegExp(`<${name}>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${name}>`))?.[1]?.trim() ?? "";
  return xml
    .split("<anime>")
    .slice(1)
    .map((a) => {
      const score = Number(tag(a, "my_score")) || 0;
      return {
        title: tag(a, "series_title"),
        year: null,
        kind: "any" as const,
        malId: Number(tag(a, "series_animedb_id")) || undefined,
        status: MAL_STATUS[tag(a, "my_status").toLowerCase()] ?? "completed",
        rating: score > 0 ? Math.min(10, score) : null,
        finishedOn: dayOf(tag(a, "my_finish_date")),
      };
    })
    .filter((e) => e.malId);
}

// ---------------------------------------------------------------- Goodreads / StoryGraph

const BOOK_STATUS: Record<string, LibraryStatus> = {
  read: "completed",
  "currently-reading": "in_progress",
  "to-read": "planned",
  "did-not-finish": "dropped",
  dnf: "dropped",
  abandoned: "dropped",
};

/** Goodreads ISBN'i Excel bozmasın diye ="978…" yazar; StoryGraph'ta ISBN yerine kendi kimliği de olabilir. */
const isbnOf = (...values: (string | undefined)[]) =>
  values.map((v) => (v ?? "").replace(/[^\dXx]/g, "").toUpperCase()).find((v) => /^(\d{13}|\d{9}[\dX])$/.test(v)) ??
  null;

/** İki sitenin dosyası da 5 yıldız üzerinden (StoryGraph çeyrek yıldızlı); 0 = puan verilmemiş. */
function readBooks(text: string): ImportEntry[] {
  return csvObjects(text)
    .filter((r) => r.Title)
    .map((r) => {
      const stars = Number(r["My Rating"] ?? r["Star Rating"]) || 0;
      const shelf = (r["Exclusive Shelf"] ?? r["Read Status"] ?? "").toLowerCase();
      const day = dayOf(r["Date Read"] ?? r["Last Date Read"]);
      // Kullanıcının kendi açtığı raf: okuduğuna dair iz varsa bitti, yoksa sonra.
      const status = BOOK_STATUS[shelf] ?? (day || stars ? "completed" : "planned");
      return {
        // "Dune (Dune, #1)" → "Dune"
        title: r.Title.replace(/\s*\([^()]*#[^()]*\)\s*$/, ""),
        year: null,
        kind: "any" as const,
        book: {
          author: (r.Author ?? r.Authors ?? "").split(",")[0].trim() || null,
          isbn: isbnOf(r.ISBN13, r.ISBN, r["ISBN/UID"]),
        },
        status,
        rating: stars > 0 ? Math.max(1, Math.min(10, Math.round(stars * 2))) : null,
        finishedOn: status === "completed" ? day : null,
      };
    });
}

// ---------------------------------------------------------------- dosya okuma

export async function parseVideoFile(
  source: Exclude<VideoSource, "anilist" | "paste">,
  asset: { uri: string; name: string; file?: File },
): Promise<ImportEntry[]> {
  const bytes = await readBytes(asset);
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  const isGz = bytes[0] === 0x1f && bytes[1] === 0x8b;
  let entries: ImportEntry[] = [];
  if (source === "letterboxd") {
    const files: Record<string, string> = {};
    if (isZip) {
      for (const [name, data] of Object.entries(unzipSync(bytes, { filter: (f) => /\.csv$/i.test(f.name) }))) {
        files[name] = strFromU8(data);
      }
    } else files[asset.name] = strFromU8(bytes);
    entries = readLetterboxd(files);
  } else if (source === "mal") {
    entries = readMal(strFromU8(isGz ? gunzipSync(bytes) : bytes));
  } else if (source === "prime") {
    // Amazon'un zip'inde Prime Video izleme geçmişi CSV'sini bul; tek CSV verildiyse doğrudan oku.
    if (isZip) {
      const files = unzipSync(bytes, { filter: (f) => /\.csv$/i.test(f.name) && /prime ?video/i.test(f.name) });
      const name =
        Object.keys(files).find((f) => /viewing ?history/i.test(f)) ?? Object.keys(files).find((f) => /watch/i.test(f));
      entries = name ? readPrime(strFromU8(files[name])) : [];
    } else entries = readPrime(strFromU8(bytes));
  } else {
    const text = strFromU8(bytes);
    entries = isBookSource(source) ? readBooks(text) : source === "netflix" ? readNetflix(text) : readImdb(text);
  }
  return entries.slice(0, maxEntries(source));
}

// ---------------------------------------------------------------- eşleştirme

const BATCH = 40;
const BOOK_BATCH = 25;

const withMedia = (media: SearchResult, { status, rating, finishedOn }: ImportEntry): MatchedEntry => ({
  media,
  status,
  rating,
  finishedOn,
});

/** Dosyadan okunanları partiler hâlinde eşleştirir; durum ve puan girişten korunur. */
export async function matchEntries(
  entries: ImportEntry[],
  onProgress: (p: number) => void,
): Promise<{ matched: MatchedEntry[]; unmatched: number }> {
  const matched: MatchedEntry[] = [];
  let unmatched = 0;

  // MyAnimeList: kimliklerle AniList'ten
  const mal = entries.filter((e) => e.malId);
  for (let i = 0; i < mal.length; i += 100) {
    const part = mal.slice(i, i + 100);
    const { data, error } = await supabase.functions.invoke<{ mal: (SearchResult | null)[] }>("video-match", {
      body: { malIds: part.map((e) => e.malId) },
    });
    if (error || !data) throw new Error(t("videoImport.matchFailedRetry"));
    data.mal.forEach((m, j) => (m ? matched.push(withMedia(m, part[j])) : unmatched++));
    onProgress(Math.min(1, (i + part.length) / entries.length));
  }

  const books = entries.filter((e) => e.book);
  for (let i = 0; i < books.length; i += BOOK_BATCH) {
    const part = books.slice(i, i + BOOK_BATCH);
    const { data, error } = await supabase.functions.invoke<{ books?: (SearchResult | null)[] }>("video-match", {
      body: { books: part.map(({ title, book }) => ({ title, ...book })) },
    });
    if (error || !data?.books) throw new Error(t("videoImport.matchFailedRetry"));
    data.books.forEach((m, j) => (m ? matched.push(withMedia(m, part[j])) : unmatched++));
    onProgress(Math.min(1, (i + part.length) / entries.length));
  }

  const rest = entries.filter((e) => !e.malId && !e.book);
  for (let i = 0; i < rest.length; i += BATCH) {
    const part = rest.slice(i, i + BATCH);
    const { data, error } = await supabase.functions.invoke<{ items: (SearchResult | null)[] }>("video-match", {
      body: { items: part.map(({ title, year, kind, imdbId }) => ({ title, year, kind, imdbId })) },
    });
    if (error || !data) throw new Error(t("videoImport.matchFailedRetry"));
    data.items.forEach((m, j) => (m ? matched.push(withMedia(m, part[j])) : unmatched++));
    onProgress(Math.min(1, (mal.length + i + part.length) / entries.length));
  }

  // Aynı yapım birden çok satırdan gelebilir: en "ileri" durum ve en yüksek puan kalsın.
  const rank: Record<LibraryStatus, number> = { completed: 3, in_progress: 2, dropped: 1, planned: 0 };
  const byId = new Map<string, MatchedEntry>();
  for (const m of matched) {
    const prev = byId.get(m.media.id);
    if (!prev) byId.set(m.media.id, m);
    else
      byId.set(m.media.id, {
        media: m.media,
        status: rank[m.status] > rank[prev.status] ? m.status : prev.status,
        rating: Math.max(m.rating ?? 0, prev.rating ?? 0) || null,
        finishedOn: later(m.finishedOn, prev.finishedOn),
      });
  }
  return { matched: [...byId.values()], unmatched };
}

/** AniList kullanıcı adıyla listeyi doğrudan çeker. */
export async function fetchAnilist(userName: string): Promise<MatchedEntry[]> {
  const { data, error } = await supabase.functions.invoke<{
    anilist?: { result: SearchResult; status: LibraryStatus; rating: number | null }[];
    error?: string;
  }>("video-match", { body: { anilistUser: userName } });
  if (error || !data?.anilist) {
    const msg = await (error as { context?: Response } | null)?.context?.json?.().catch(() => null);
    throw new Error(msg?.error ?? t("videoImport.anilistFailed"));
  }
  return data.anilist.map((e) => ({ media: e.result, status: e.status, rating: e.rating }));
}

/**
 * Kütüphaneye yazar. Puanı olanlar puanıyla; olmayanlarda mevcut puan korunur.
 * source = "import": Akış'a yüzlerce satır düşmesin (Akış yalnızca elle eklenenleri gösterir).
 */
export async function saveImported(_userId: string, entries: MatchedEntry[]) {
  await importLibraryEntries(
    entries.map((e) => ({ mediaId: e.media.id, status: e.status, rating: e.rating, finishedOn: e.finishedOn })),
  );
}
