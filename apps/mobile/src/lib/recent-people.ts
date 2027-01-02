import type { UserSummary } from "@momenta/shared";
import AsyncStorage from "@react-native-async-storage/async-storage";

/** Aramadan açılan son profiller: yalnızca bu telefonda, hesap başına, en fazla bu kadar. */
const MAX = 8;
const keyOf = (myId: string) => `recent-people:${myId}`;

export type RecentPerson = Pick<UserSummary, "id" | "username" | "displayName" | "avatarUrl">;

export async function getRecentPeople(myId: string): Promise<RecentPerson[]> {
  try {
    const list: unknown = JSON.parse((await AsyncStorage.getItem(keyOf(myId))) ?? "[]");
    return Array.isArray(list) ? (list as RecentPerson[]) : [];
  } catch {
    return [];
  }
}

const save = (myId: string, list: RecentPerson[]) =>
  AsyncStorage.setItem(keyOf(myId), JSON.stringify(list)).catch(() => {});

export async function addRecentPerson(myId: string, { id, username, displayName, avatarUrl }: RecentPerson) {
  const others = (await getRecentPeople(myId)).filter((p) => p.id !== id);
  await save(myId, [{ id, username, displayName, avatarUrl }, ...others].slice(0, MAX));
}

export async function removeRecentPerson(myId: string, id: string) {
  await save(
    myId,
    (await getRecentPeople(myId)).filter((p) => p.id !== id),
  );
}

export const clearRecentPeople = (myId: string) => AsyncStorage.removeItem(keyOf(myId)).catch(() => {});
