import AsyncStorage from "@react-native-async-storage/async-storage";

import type { MomoMoment } from "@/lib/momo-moment";
import { milestone, momoTopic, rememberSaid } from "@/lib/momo-topic";
import { createSupabaseMock } from "@/test-utils/supabase-mock";

const mockDb = createSupabaseMock();
jest.mock("@/lib/supabase", () => ({
  get supabase() {
    return mockDb.supabase;
  },
}));

const go = (season: number, episode: number, from = { season, episode: episode - 1 }): MomoMoment => ({
  mediaId: "m1",
  kind: "progress",
  season,
  episode,
  from,
});
/** Konuşur ve söylediğini hatırlar; susarsa null. */
async function talk(m: MomoMoment, text = "Mırr.") {
  const topic = await momoTopic(m);
  if (topic) await rememberSaid(topic, text);
  return topic?.topic ?? null;
}

beforeEach(async () => {
  mockDb.reset();
  await AsyncStorage.clear();
});

it("sıradan bölümde susar; sezon finalinde ve çok uzun eserde 250 bölümde bir konuşur", () => {
  expect(milestone(go(1, 3), "tv", [10, 8])).toBeNull();
  expect(milestone(go(1, 10), "tv", [10, 8])).toEqual({ topic: "s1", finale: 1 });
  expect(milestone(go(2, 8), "tv", [10, 8])).toEqual({ topic: "s2", finale: 2 });
  expect(milestone(go(1, 249), "anime", [1200])).toBeNull();
  expect(milestone(go(1, 250), "anime", [1200])).toEqual({ topic: "n250" });
  // Toplu ilerletmede sınırın üstünden atlansa da sayılır; önceki sezonlar toplama girer.
  expect(milestone(go(1, 510, { season: 1, episode: 240 }), "manga", null)).toEqual({ topic: "n500" });
  expect(milestone(go(2, 51), "tv", [199, 100])).toEqual({ topic: "n250" });
  expect(milestone(go(1, 260, { season: 1, episode: 100 }), "book", null)).toBeNull();
});

it("aynı esere her gün girilse de ekleme, başlama ve her final bir kez konuşulur", async () => {
  const media = { data: { type: "tv", season_episodes: [2, 2] } };
  mockDb.respond("from:media_items", media, media, media);
  const said = [];
  for (const m of [
    { mediaId: "m1", kind: "planned" } as const,
    { mediaId: "m1", kind: "planned" } as const,
    { mediaId: "m1", kind: "in_progress" } as const,
    go(1, 1),
    go(1, 2),
    go(1, 2),
    { mediaId: "m1", kind: "in_progress" } as const,
    { mediaId: "m2", kind: "planned" } as const,
  ])
    said.push(await talk(m));
  expect(said).toEqual(["planned", null, "in_progress", null, "s1", null, null, "planned"]);
});

it("tekrar izlemede yeniden konuşur ve önceden söylediklerini bilir", async () => {
  const start = { mediaId: "m1", kind: "in_progress" } as const;
  expect(await talk(start, "İlk.")).toBe("in_progress");
  // Bittiğinde hak dolmuş olabilir: söz çıkmasa da bittiği bilinir.
  expect((await momoTopic({ mediaId: "m1", kind: "completed" }))?.topic).toBe("completed");
  expect(await momoTopic({ mediaId: "m1", kind: "completed" })).toBeNull();
  expect(await momoTopic(start)).toMatchObject({ topic: "in_progress", said: ["İlk."] });
  await talk(start, "İkinci.");
  expect(await momoTopic(start)).toBeNull();
});

it("konuşma hakkı yokken susulan konu sonra konuşulabilir", async () => {
  const plan = { mediaId: "m1", kind: "planned" } as const;
  expect(await momoTopic(plan)).not.toBeNull();
  expect(await talk(plan)).toBe("planned");
});

it("bozuk kayıt sıfırdan başlar", async () => {
  await AsyncStorage.setItem("momenta.momoWorks", "{bozuk");
  expect(await talk({ mediaId: "m1", kind: "planned" })).toBe("planned");
});
