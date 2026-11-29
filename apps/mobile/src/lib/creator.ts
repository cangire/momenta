import type { CreationKind } from "@momenta/shared";

import { supabase } from "@/lib/supabase";

/** Üretici paneli: bir eserin sayıları ve son öne çıkarmasının sonucu. */
export interface CreationStats {
  creationId: string;
  title: string;
  kind: CreationKind;
  coverUrl: string | null;
  createdAt: string;
  releaseDate: string | null;
  views: number;
  views7d: number;
  likes: number;
  comments: number;
  critiques: number;
  inLibrary: number;
  promo: { status: string; endsAt: string | null; views: number; clicks: number } | null;
}

export async function getCreatorStats(): Promise<{ followers: number; works: CreationStats[] }> {
  const { data, error } = await supabase.rpc("my_creator_stats");
  if (error) throw error;
  type Row = {
    creation_id: string;
    title: string;
    kind: CreationKind;
    cover_url: string | null;
    created_at: string;
    release_date: string | null;
    views: number;
    views_7d: number;
    likes: number;
    comments: number;
    critiques: number;
    in_library: number;
    promo_status: string | null;
    promo_ends_at: string | null;
    promo_views: number;
    promo_clicks: number;
    followers: number;
  };
  const rows = (data as Row[]) ?? [];
  let followers = rows[0]?.followers ?? 0;
  if (rows.length === 0) {
    const { data: me } = await supabase.auth.getUser();
    if (me.user) {
      const { count } = await supabase
        .from("follows")
        .select("follower_id", { count: "exact", head: true })
        .eq("following_id", me.user.id);
      followers = count ?? 0;
    }
  }
  return {
    followers,
    works: rows.map((r) => ({
      creationId: r.creation_id,
      title: r.title,
      kind: r.kind,
      coverUrl: r.cover_url,
      createdAt: r.created_at,
      releaseDate: r.release_date,
      views: r.views,
      views7d: r.views_7d,
      likes: r.likes,
      comments: r.comments,
      critiques: r.critiques,
      inLibrary: r.in_library,
      promo: r.promo_status
        ? { status: r.promo_status, endsAt: r.promo_ends_at, views: r.promo_views, clicks: r.promo_clicks }
        : null,
    })),
  };
}

/** Eser sayfası açılınca: görüntülenme (kişi başı günde bir; kendi eserin sayılmaz). */
export function logCreationView(creationId: string) {
  supabase.rpc("log_creation_view", { p_creation: creationId }).then(
    () => {},
    () => {},
  );
}
