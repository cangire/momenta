import { supabase } from "@/lib/supabase";

export interface AppNotification {
  id: string;
  kind: string;
  title: string;
  body: string;
  url: string | null;
  createdAt: string;
  readAt: string | null;
  actor: { username: string; displayName: string | null; avatarUrl: string | null } | null;
}

export async function getNotifications(): Promise<AppNotification[]> {
  const { data, error } = await supabase
    .from("notifications")
    .select(
      "id, kind, title, body, url, created_at, read_at, actor:profiles!notifications_actor_id_fkey(username, display_name, avatar_url)",
    )
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw error;
  return (data ?? []).map((n) => {
    const a = (Array.isArray(n.actor) ? n.actor[0] : n.actor) as
      { username: string; display_name: string | null; avatar_url: string | null } | null | undefined;
    return {
      id: n.id,
      kind: n.kind,
      title: n.title,
      body: n.body,
      url: n.url,
      createdAt: n.created_at,
      readAt: n.read_at,
      actor: a ? { username: a.username, displayName: a.display_name, avatarUrl: a.avatar_url } : null,
    };
  });
}

export async function unreadNotificationCount(): Promise<number> {
  const { count } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .is("read_at", null);
  return count ?? 0;
}

export async function markAllNotificationsRead(myId: string) {
  await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("user_id", myId)
    .is("read_at", null);
}
