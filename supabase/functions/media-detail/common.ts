import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { mergeMetadata, metadataDiff } from "../_shared/metadata.ts";

export type Meta = Record<string, unknown>;

export interface Media {
  id: string;
  type: string;
  title: string;
  original_title: string | null;
  year: number | null;
  poster_url: string | null;
  genres: string[];
}

export const COUNTRY = "TR";
/** Bölgeye bağlı olmayan linkler (AniList) bu "ülke" koduyla saklanır. */
export const GLOBAL = "GLOBAL";
export const CACHE_MS = 24 * 60 * 60 * 1000;
/** Detay biçimi değişince artır — eski önbellek beklemeden tazelenir. */
export const DETAIL_VERSION = 16;

export const str = (v: unknown) => (typeof v === "string" ? v : null);
export const num = (v: unknown) => (typeof v === "number" ? v : null);
/** Boş metin de yok sayılır. */
export const str0 = (v: unknown) => (typeof v === "string" && v ? v : null);
export const num0 = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** İçeriğin ek bilgisi: adımlar `meta`yı değiştirir, `save` yalnızca değişen alanları yazar. */
export class MetaStore {
  private saved: Meta;
  constructor(
    private db: SupabaseClient,
    private id: string,
    public meta: Meta,
  ) {
    this.saved = { ...meta };
  }
  async save(): Promise<void> {
    const { patch, remove } = metadataDiff(this.saved, this.meta);
    await mergeMetadata(this.db, this.id, patch, remove);
    this.saved = { ...this.meta };
  }
}
