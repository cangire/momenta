import type { SearchResult } from "@momenta/shared";
import { strFromU8, unzipSync } from "fflate";
import { Platform } from "react-native";

import { t as tr } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";

// Spotify "Hesap verileri" (my_spotify_data.zip → YourLibrary.json, Playlist*.json) ve
// Google Takeout YouTube Music (…/music library songs.csv) dosyalarını okur.

export interface ParsedLibrary {
  tracks: { title: string; artist: string }[];
  albums: { title: string; artist: string }[];
  shows: { name: string; publisher: string | null }[];
  artists: { name: string }[];
  /** Hangi dosyalardan okunduğu (kullanıcıya göstermek için). */
  files: string[];
}

/** Çok büyük kitaplıklarda eşleştirme dakikalar sürmesin. */
export const LIMITS = { tracks: 600, albums: 300, shows: 60, artists: 200 };

const empty = (): ParsedLibrary => ({ tracks: [], albums: [], shows: [], artists: [], files: [] });
const key = (...parts: string[]) => parts.map((p) => p.toLocaleLowerCase("tr").trim()).join("|");

function dedupe<T>(list: T[], k: (t: T) => string): T[] {
  const seen = new Set<string>();
  return list.filter((x) => {
    const id = k(x);
    if (!id || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

/** Tırnaklı alanları destekleyen basit CSV okuyucu. */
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

/** YouTube Music kitaplık CSV'si: başlıklara göre sütunları bul (Takeout dili değişebilir). */
function readYoutubeCsv(text: string, out: ParsedLibrary): boolean {
  const rows = parseCsv(text.replace(/^﻿/, ""));
  if (rows.length < 2) return false;
  const head = rows[0].map((h) => h.toLowerCase());
  const col = (re: RegExp) => head.findIndex((h) => re.test(h));
  const title = col(/song title|şarkı (adı|başlığı)|^title$|başlık/);
  const artist = col(/artist name 1|^artist|sanatçı/);
  if (title < 0 || artist < 0) return false;
  for (const r of rows.slice(1)) {
    const t = r[title]?.trim();
    const a = r[artist]?.trim();
    if (!t || !a) continue;
    // Şarkının albümünü ayrıca eklemiyoruz: beğenilen tek şarkı albümün tamamını "dinledim" yapmasın.
    out.tracks.push({ title: t, artist: a });
  }
  return true;
}

interface SpotifyLibrary {
  tracks?: { artist?: string; album?: string; track?: string }[];
  albums?: { artist?: string; album?: string }[];
  shows?: { name?: string; publisher?: string }[];
  artists?: { name?: string }[];
}
interface SpotifyPlaylists {
  playlists?: { items?: { track?: { trackName?: string; artistName?: string } | null }[] }[];
}

function readSpotifyJson(name: string, text: string, out: ParsedLibrary): boolean {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return false;
  }
  if (/playlist/i.test(name)) {
    const p = data as SpotifyPlaylists;
    if (!Array.isArray(p.playlists)) return false;
    for (const pl of p.playlists)
      for (const it of pl.items ?? [])
        if (it.track?.trackName && it.track.artistName)
          out.tracks.push({ title: it.track.trackName, artist: it.track.artistName });
    return true;
  }
  const lib = data as SpotifyLibrary;
  if (!lib || (!lib.tracks && !lib.albums && !lib.shows && !lib.artists)) return false;
  for (const t of lib.tracks ?? []) if (t.track && t.artist) out.tracks.push({ title: t.track, artist: t.artist });
  for (const a of lib.albums ?? []) if (a.album && a.artist) out.albums.push({ title: a.album, artist: a.artist });
  for (const s of lib.shows ?? []) if (s.name) out.shows.push({ name: s.name, publisher: s.publisher ?? null });
  for (const a of lib.artists ?? []) if (a.name) out.artists.push({ name: a.name });
  return true;
}

function readOne(name: string, text: string, out: ParsedLibrary) {
  const base = name.split("/").pop() ?? name;
  const ok = /\.csv$/i.test(base)
    ? readYoutubeCsv(text, out)
    : /\.json$/i.test(base)
      ? readSpotifyJson(base, text, out)
      : false;
  if (ok) out.files.push(base);
}

/** Seçilen dosyanın baytları (web'de File nesnesi, telefonda dosya yolu). */
async function readBytes(asset: { uri: string; file?: File }): Promise<Uint8Array> {
  if (Platform.OS === "web" && asset.file) return new Uint8Array(await asset.file.arrayBuffer());
  const { File: FsFile } = await import("expo-file-system");
  return new FsFile(asset.uri).bytes();
}

/** Zip, JSON ya da CSV dosyasını okuyup kitaplığa çevirir. */
export async function parseLibraryFile(asset: { uri: string; name: string; file?: File }): Promise<ParsedLibrary> {
  const out = empty();
  const bytes = await readBytes(asset);
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  if (isZip) {
    // Yalnızca işimize yarayan dosyaları aç (Takeout arşivinde videolar da olabilir).
    const files = unzipSync(bytes, {
      filter: (f) =>
        /YourLibrary\.json$|Playlist\d*\.json$/i.test(f.name) ||
        (/\.csv$/i.test(f.name) && /music|müzik|muzik/i.test(f.name) && !/playlists?\//i.test(f.name)),
    });
    for (const [name, data] of Object.entries(files)) readOne(name, strFromU8(data), out);
  } else {
    readOne(asset.name, strFromU8(bytes), out);
  }
  return {
    tracks: dedupe(out.tracks, (t) => key(t.title, t.artist)).slice(0, LIMITS.tracks),
    albums: dedupe(out.albums, (a) => key(a.title, a.artist)).slice(0, LIMITS.albums),
    shows: dedupe(out.shows, (s) => key(s.name)).slice(0, LIMITS.shows),
    artists: dedupe(out.artists, (a) => key(a.name)).slice(0, LIMITS.artists),
    files: out.files,
  };
}

export interface MatchResult {
  tracks: SearchResult[];
  albums: SearchResult[];
  shows: SearchResult[];
  artists: { id: string; name: string; photoUrl: string | null }[];
  unmatched: number;
}

const BATCH = { tracks: 60, albums: 40, shows: 12, artists: 40 };

/** Partiler hâlinde eşleştirir; onProgress(0–1) ilerlemeyi bildirir. */
export async function matchLibrary(lib: ParsedLibrary, onProgress: (p: number) => void): Promise<MatchResult> {
  const result: MatchResult = { tracks: [], albums: [], shows: [], artists: [], unmatched: 0 };
  const total = lib.tracks.length + lib.albums.length + lib.shows.length + lib.artists.length;
  let done = 0;
  const kinds = ["tracks", "albums", "shows", "artists"] as const;
  for (const kind of kinds) {
    const list = lib[kind] as unknown[];
    for (let i = 0; i < list.length; i += BATCH[kind]) {
      const part = list.slice(i, i + BATCH[kind]);
      const { data, error } = await supabase.functions.invoke<Record<string, unknown[]>>("music-match", {
        body: { [kind]: part },
      });
      if (error || !data) throw new Error(tr("musicImport.matchFailedRetry"));
      const hits = (data[kind] ?? []) as unknown[];
      for (const h of hits) {
        if (h) (result[kind] as unknown[]).push(h);
        else result.unmatched++;
      }
      done += part.length;
      onProgress(total ? done / total : 1);
    }
  }
  // Aynı albüm birden çok şarkıdan gelebilir.
  const byId = <T extends { id: string }>(l: T[]) => [...new Map(l.map((x) => [x.id, x])).values()];
  return {
    tracks: byId(result.tracks),
    albums: byId(result.albums),
    shows: byId(result.shows),
    artists: byId(result.artists),
    unmatched: result.unmatched,
  };
}
