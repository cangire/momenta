import type { MediaType } from "@momenta/shared";

import { supabase } from "@/lib/supabase";

/** Akışa serpiştirilen kartlar: sponsorlu (yönetici panelinden) ya da fırsat (izleyeceğin oyun indirimde). */
export type Promo =
  | {
      kind: "sponsored";
      id: string;
      advertiser: string;
      title: string;
      body: string | null;
      imageUrl: string | null;
      ctaLabel: string;
      linkUrl: string | null;
      mediaId: string | null;
      mediaTitle: string | null;
      mediaPoster: string | null;
      /** Üreticinin öne çıkardığı eser (kart eserin sayfasına götürür). */
      creationId: string | null;
    }
  | {
      kind: "deal";
      id: string;
      mediaId: string;
      title: string;
      posterUrl: string | null;
      currency: string;
      initialCents: number;
      finalCents: number;
      discountPercent: number;
    };

export async function getFeedPromos(): Promise<Promo[]> {
  const [{ data: sp }, { data: deals }] = await Promise.all([
    supabase.rpc("my_sponsored", { p_limit: 3 }),
    supabase.rpc("my_deals"),
  ]);
  type SpRow = {
    id: string;
    advertiser: string;
    title: string;
    body: string | null;
    image_url: string | null;
    cta_label: string;
    link_url: string | null;
    media_id: string | null;
    media_title: string | null;
    media_poster: string | null;
    creation_id: string | null;
  };
  type DealRow = {
    media_id: string;
    title: string;
    poster_url: string | null;
    currency: string;
    initial_cents: number;
    final_cents: number;
    discount_percent: number;
  };
  const sponsored: Promo[] = ((sp as SpRow[]) ?? []).map((r) => ({
    kind: "sponsored",
    id: r.id,
    advertiser: r.advertiser,
    title: r.title,
    body: r.body,
    imageUrl: r.image_url,
    ctaLabel: r.cta_label,
    linkUrl: r.link_url,
    mediaId: r.media_id,
    mediaTitle: r.media_title,
    mediaPoster: r.media_poster,
    creationId: r.creation_id,
  }));
  const dealCards: Promo[] = ((deals as DealRow[]) ?? []).slice(0, 2).map((r) => ({
    kind: "deal",
    id: `deal-${r.media_id}`,
    mediaId: r.media_id,
    title: r.title,
    posterUrl: r.poster_url,
    currency: r.currency,
    initialCents: r.initial_cents,
    finalCents: r.final_cents,
    discountPercent: r.discount_percent,
  }));
  // Sponsorlu ve fırsat kartları sırayla.
  const out: Promo[] = [];
  while (sponsored.length || dealCards.length) {
    if (sponsored.length) out.push(sponsored.shift()!);
    if (dealCards.length) out.push(dealCards.shift()!);
  }
  return out;
}

export function logAdEvent(placementId: string, kind: "view" | "click") {
  supabase.rpc("log_ad_event", { p_placement: placementId, p_kind: kind }).then(
    () => {},
    () => {},
  );
}

/** İlk kart bu kadar gönderiden sonra, sonrakiler her `every` gönderide bir. */
const FIRST_PROMO_AFTER = 3;

/** `n`. gönderiden sonra kart girer mi (3, 9, 15… için evet). */
export const isPromoSlot = (n: number, every = 6) =>
  n === FIRST_PROMO_AFTER || (n > FIRST_PROMO_AFTER && (n - FIRST_PROMO_AFTER) % every === 0);

/**
 * Akış listesine kart ekler: ilki 3. gönderiden sonra, sonra her `every` gönderide bir (kartlar tekrar etmez).
 * Akış kısaysa ve hiç kart girmediyse sona bir kart eklenir: ödenmiş öne çıkarma hiç görünmeden kalmasın.
 */
export function withPromos<T>(
  items: T[],
  promos: Promo[],
  every = 6,
  start = 0,
): { list: (T | { promo: Promo; key: string })[]; used: number } {
  const list: (T | { promo: Promo; key: string })[] = [];
  let used = start;
  items.forEach((item, i) => {
    list.push(item);
    if (isPromoSlot(i + 1, every) && used < promos.length) {
      list.push({ promo: promos[used], key: `promo-${promos[used].id}` });
      used++;
    }
  });
  if (used === start && items.length > 0 && used < promos.length) {
    list.push({ promo: promos[used], key: `promo-${promos[used].id}` });
    used++;
  }
  return { list, used };
}

export const isPromoItem = (x: unknown): x is { promo: Promo; key: string } =>
  typeof x === "object" && x !== null && "promo" in x;

// ---------------------------------------------------------------------------
// Yönetici

export interface AdStat {
  id: string;
  advertiser: string;
  title: string;
  body: string | null;
  imageUrl: string | null;
  ctaLabel: string;
  linkUrl: string | null;
  mediaId: string | null;
  targetTypes: MediaType[];
  targetGenres: string[];
  startsAt: string;
  endsAt: string | null;
  active: boolean;
  weight: number;
  views: number;
  clicks: number;
  /** Üretici başvurularında: bekliyor / ödeme bekliyor / onaylı / reddedildi (yönetici reklamları hep onaylı). */
  status: "pending" | "unpaid" | "approved" | "rejected";
  creationId: string | null;
  requestedBy: string | null;
  days: number | null;
  paid: boolean;
}

export async function getAdStats(): Promise<AdStat[]> {
  const { data, error } = await supabase.rpc("admin_ad_stats");
  if (error) throw error;
  type Row = {
    id: string;
    advertiser: string;
    title: string;
    body: string | null;
    image_url: string | null;
    cta_label: string;
    link_url: string | null;
    media_id: string | null;
    target_types: MediaType[];
    target_genres: string[];
    starts_at: string;
    ends_at: string | null;
    active: boolean;
    weight: number;
    views: number;
    clicks: number;
    status: AdStat["status"];
    creation_id: string | null;
    requested_by_username: string | null;
    days: number | null;
    paid: boolean;
  };
  return ((data as Row[]) ?? []).map((r) => ({
    id: r.id,
    advertiser: r.advertiser,
    title: r.title,
    body: r.body,
    imageUrl: r.image_url,
    ctaLabel: r.cta_label,
    linkUrl: r.link_url,
    mediaId: r.media_id,
    targetTypes: r.target_types ?? [],
    targetGenres: r.target_genres ?? [],
    startsAt: r.starts_at,
    endsAt: r.ends_at,
    active: r.active,
    weight: r.weight,
    views: r.views,
    clicks: r.clicks,
    status: r.status,
    creationId: r.creation_id,
    requestedBy: r.requested_by_username,
    days: r.days,
    paid: r.paid,
  }));
}

export async function reviewPromo(id: string, approve: boolean, note?: string) {
  const { error } = await supabase.rpc("admin_review_promo", { p_id: id, p_approve: approve, p_note: note ?? null });
  if (error) throw error;
}

/** Yönetici: bekleyen / ödeme bekleyen başvuruyu ödemesiz yayına al. */
export async function adminStartPromoFree(id: string) {
  const { error } = await supabase.rpc("admin_start_promo_free", { p_id: id });
  if (error) throw error;
}

/** Yönetici: başvuru olmadan bir eseri ücretsiz öne çıkar. */
export async function adminFeatureCreation(creationId: string, days: 7 | 14 | 30) {
  const { error } = await supabase.rpc("admin_feature_creation", { p_creation: creationId, p_days: days });
  if (error) throw error;
}

// ---------------------------------------------------------------------------
// Üretici: eserini öne çıkar

export interface CreationPromo {
  id: string;
  status: "pending" | "unpaid" | "approved" | "rejected";
  title: string;
  body: string | null;
  startsAt: string;
  endsAt: string | null;
  reviewNote: string | null;
  views: number;
  clicks: number;
  days: number | null;
  /** Üretici üyeliğiyle bu ayki ücretsiz hak duruyor mu. */
  freeAvailable: boolean;
}

export async function getMyCreationPromo(creationId: string): Promise<CreationPromo | null> {
  const { data, error } = await supabase.rpc("my_creation_promo", { p_creation: creationId });
  if (error) throw error;
  const r = (data as Record<string, unknown>[] | null)?.[0];
  if (!r) return null;
  return {
    id: r.id as string,
    status: r.status as CreationPromo["status"],
    title: r.title as string,
    body: (r.body as string | null) ?? null,
    startsAt: r.starts_at as string,
    endsAt: (r.ends_at as string | null) ?? null,
    reviewNote: (r.review_note as string | null) ?? null,
    views: r.views as number,
    clicks: r.clicks as number,
    days: (r.days as number | null) ?? null,
    freeAvailable: !!r.free_available,
  };
}

export async function requestCreationPromo(creationId: string, title: string, body: string, days: 7 | 14 | 30) {
  const { error } = await supabase.rpc("request_creation_promo", {
    p_creation: creationId,
    p_title: title,
    p_body: body,
    p_days: days,
  });
  if (error) throw new Error(error.message);
}

export async function saveAd(
  id: string | null,
  ad: {
    advertiser: string;
    title: string;
    body: string;
    imageUrl: string | null;
    ctaLabel: string;
    linkUrl: string;
    targetTypes: MediaType[];
    targetGenres: string[];
    endsAt: string | null;
    weight: number;
    active: boolean;
  },
) {
  const row = {
    advertiser: ad.advertiser.trim(),
    title: ad.title.trim(),
    body: ad.body.trim() || null,
    image_url: ad.imageUrl,
    cta_label: ad.ctaLabel.trim() || "İncele",
    link_url: ad.linkUrl.trim() || null,
    target_types: ad.targetTypes,
    target_genres: ad.targetGenres,
    ends_at: ad.endsAt,
    weight: ad.weight,
    active: ad.active,
  };
  const { error } = id
    ? await supabase.from("sponsored_placements").update(row).eq("id", id)
    : await supabase.from("sponsored_placements").insert(row);
  if (error) throw error;
}

export async function setAdActive(id: string, active: boolean) {
  const { error } = await supabase.from("sponsored_placements").update({ active }).eq("id", id);
  if (error) throw error;
}

export async function deleteAd(id: string) {
  const { error } = await supabase.from("sponsored_placements").delete().eq("id", id);
  if (error) throw error;
}

export async function uploadAdImage(uri: string, mimeType: string): Promise<string> {
  const { File } = await import("expo-file-system");
  const ext =
    mimeType === "image/png" ? "png" : mimeType === "image/webp" ? "webp" : mimeType === "image/gif" ? "gif" : "jpg";
  const path = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const bytes = await new File(uri).bytes();
  const bucket = supabase.storage.from("ads");
  const { error } = await bucket.upload(path, bytes, { contentType: mimeType });
  if (error) throw error;
  return bucket.getPublicUrl(path).data.publicUrl;
}

/** "Sizden gelenler" şeridi: yayındaki öne çıkarılmış eserler (zevke yakın olanlar önce). */
export interface FeaturedCreation {
  placementId: string;
  creationId: string;
  title: string;
  kind: string;
  coverUrl: string | null;
  author: string;
}

export async function getFeaturedCreations(): Promise<FeaturedCreation[]> {
  const { data, error } = await supabase.rpc("featured_creations", { p_limit: 8 });
  if (error) throw error;
  type Row = {
    placement_id: string;
    creation_id: string;
    title: string;
    kind: string;
    cover_url: string | null;
    username: string;
    display_name: string | null;
  };
  return ((data as Row[]) ?? []).map((r) => ({
    placementId: r.placement_id,
    creationId: r.creation_id,
    title: r.title,
    kind: r.kind,
    coverUrl: r.cover_url,
    author: r.display_name ?? r.username,
  }));
}

/** Üretici üyeliğiyle bu ayki ücretsiz öne çıkarma hakkı duruyor mu. */
export async function getPromoFreeAvailable(userId: string): Promise<boolean> {
  const { data } = await supabase.rpc("promo_free_available", { p_user: userId });
  return data === true;
}
