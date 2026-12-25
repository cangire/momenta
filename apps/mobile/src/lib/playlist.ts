import type { ListEntry, SearchResult } from "@momenta/shared";

import { supabase } from "@/lib/supabase";

/** Bir seferde yapıştırılabilecek şarkı: eşleştirme saniyede en çok ~4 şarkı arıyor. */
export const MAX_SONGS = 100;
const BATCH = 25;

export interface SongLine {
  /** Kullanıcının yazdığı satır (bulunamayınca aynen gösterilir). */
  line: string;
  artist: string;
  title: string;
}

/** "Sanatçı - Şarkı" satırları; baştaki sıra numarası ve yinelenen satırlar atılır. */
export function parseSongs(text: string): { songs: SongLine[]; unread: string[] } {
  const songs: SongLine[] = [];
  const unread: string[] = [];
  const seen = new Set<string>();
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/^\s*(?:\d{1,3}[.)]|[•*])\s+/, "").trim();
    if (!line || seen.has(line.toLocaleLowerCase())) continue;
    seen.add(line.toLocaleLowerCase());
    const m = /^(.+?)\s+[-–—]\s+(.+)$/.exec(line);
    if (m) songs.push({ line, artist: m[1].trim(), title: m[2].trim() });
    else unread.push(line);
  }
  return { songs, unread };
}

async function matchBatch(tracks: { artist: string; title: string }[]): Promise<(SearchResult | null)[]> {
  const { data, error } = await supabase.functions.invoke<{ tracks: (SearchResult | null)[] }>("music-match", {
    body: { tracks },
  });
  if (error || !data) throw error ?? new Error("music-match");
  return tracks.map((_, i) => data.tracks?.[i] ?? null);
}

/** Şarkıları bulur. "Şarkı - Sanatçı" sırasıyla yazılmış olabilir: bulunamayan satır ters sırayla bir kez daha aranır. */
export async function matchSongs(
  songs: SongLine[],
  onProgress: (done: number) => void,
): Promise<{ found: SearchResult[]; missing: string[] }> {
  const found = new Map<string, SearchResult>();
  const missing: string[] = [];
  for (let i = 0; i < songs.length; i += BATCH) {
    const part = songs.slice(i, i + BATCH);
    const hits = await matchBatch(part.map(({ artist, title }) => ({ artist, title })));
    const retry = part.flatMap((_, k) => (hits[k] ? [] : [k]));
    if (retry.length) {
      const again = await matchBatch(retry.map((k) => ({ artist: part[k].title, title: part[k].artist })));
      retry.forEach((k, n) => (hits[k] = again[n]));
    }
    part.forEach((s, k) => {
      const hit = hits[k];
      if (hit) found.set(hit.id, hit);
      else missing.push(s.line);
    });
    onProgress(i + part.length);
  }
  return { found: [...found.values()], missing };
}

export const tracksOf = (entries: ListEntry[]) =>
  entries.filter((e) => e.media.type === "music" && e.musicKind === "track");

/** Listedeki şarkı sayısı (albümler sayılmaz: aktarma siteleri satır satır şarkı ister). */
export const songCount = (entries: ListEntry[]) => tracksOf(entries).length;

/** Listenin tamamı müzik mi (boş liste değil). */
export const isPlaylist = (entries: ListEntry[]) =>
  entries.length > 0 && entries.every((e) => e.media.type === "music");

/** Başka bir müzik uygulamasına taşımak için: her satırda "Sanatçı - Şarkı". Müzikte originalTitle sanatçının adıdır. */
export const songsAsText = (entries: ListEntry[]) =>
  tracksOf(entries)
    .map(({ media: m }) => (m.originalTitle ? `${m.originalTitle} - ${m.title}` : m.title))
    .join("\n");

const songQuery = (m: SearchResult) => encodeURIComponent([m.originalTitle, m.title].filter(Boolean).join(" "));

/** Şarkıyı aramada açan düz bağlantılar; uygulama yüklüyse orada açılır. */
export const SONG_APPS: { name: string; url: (m: SearchResult) => string }[] = [
  { name: "Spotify", url: (m) => `https://open.spotify.com/search/${songQuery(m)}` },
  { name: "YouTube Music", url: (m) => `https://music.youtube.com/search?q=${songQuery(m)}` },
];
