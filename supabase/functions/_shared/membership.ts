// Üretici üyeliği: satın alma (creator_until) ya da yönetici hediyesi (creator_comp_until) bugünden sonraysa etkin.
// Veritabanındaki has_creator_membership() ile aynı kural; creator_paywall ayarına bakmaz (gelişmiş editör, hareketli
// anlık ve yapay zekâ düzenlemesi her zaman üyelikte).

export type MembershipRow = { creator_until?: string | null; creator_comp_until?: string | null } | null;

export function creatorActive(row: MembershipRow, now = Date.now()): boolean {
  if (!row) return false;
  return [row.creator_until, row.creator_comp_until].some((d) => typeof d === "string" && Date.parse(d) > now);
}

// deno-lint-ignore no-explicit-any
export async function hasCreatorMembership(db: any, userId: string): Promise<boolean> {
  const { data } = await db.from("memberships").select("*").eq("user_id", userId).maybeSingle();
  return creatorActive(data as MembershipRow);
}
