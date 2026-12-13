/**
 * Gizli hesaplardan hangileri bakana kapalı: kendisi değilse ve takip etmiyorsa. Yönetici istemcisiyle (RLS'siz)
 * okunan başkalarının içeriğini süzmek için (Reels).
 */
export function hiddenPrivateOwners(
  privateIds: Iterable<string>,
  followedIds: Iterable<string>,
  me: string,
): Set<string> {
  const followed = new Set(followedIds);
  const hidden = new Set<string>();
  for (const id of privateIds) if (id !== me && !followed.has(id)) hidden.add(id);
  return hidden;
}
