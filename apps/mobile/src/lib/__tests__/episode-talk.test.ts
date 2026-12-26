import { getEpisodeTalks, hasReached, neighbour } from "@/lib/episode-talk";
import { createSupabaseMock } from "@/test-utils/supabase-mock";

const mockDb = createSupabaseMock();
jest.mock("@/lib/supabase", () => ({
  get supabase() {
    return mockDb.supabase;
  },
}));

const viewer = (season: number, episode: number, status: "in_progress" | "completed" | null = "in_progress") => ({
  status,
  season,
  episode,
});

it("yorumlar gelinen bölüme kadar açık, sonrası kapalı", () => {
  expect(hasReached(viewer(2, 5), { season: 2, episode: 5 })).toBe(true);
  expect(hasReached(viewer(2, 5), { season: 1, episode: 10 })).toBe(true);
  expect(hasReached(viewer(2, 5), { season: 2, episode: 6 })).toBe(false);
  expect(hasReached(viewer(1, 0, null), { season: 1, episode: 1 })).toBe(false);
  expect(hasReached(viewer(1, 0, "completed"), { season: 3, episode: 1 })).toBe(true);
});

it("önceki / sonraki bölüm sezon sınırını atlar, uçlarda durur", () => {
  const s = [10, 8];
  expect(neighbour(s, { season: 1, episode: 10 }, 1)).toEqual({ season: 2, episode: 1 });
  expect(neighbour(s, { season: 2, episode: 1 }, -1)).toEqual({ season: 1, episode: 10 });
  expect(neighbour(s, { season: 2, episode: 8 }, 1)).toBeNull();
  expect(neighbour(s, { season: 1, episode: 1 }, -1)).toBeNull();
  expect(neighbour(null, { season: 1, episode: 7 }, 1)).toEqual({ season: 1, episode: 8 });
});

it("sunucuda henüz yoksa null döner (bağlantı gizlenir)", async () => {
  mockDb.respond("rpc:episode_talks", { error: { message: "yok" } });
  expect(await getEpisodeTalks("m")).toBeNull();
});
