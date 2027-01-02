import { finishAgain, restartAt, startAgain, undoStartAgain } from "@/lib/finish";
import { type MomoMoment, onMomoMoment } from "@/lib/momo-moment";
import { createSupabaseMock } from "@/test-utils/supabase-mock";

const mockDb = createSupabaseMock();
jest.mock("@/lib/supabase", () => ({
  get supabase() {
    return mockDb.supabase;
  },
}));

it("tekrar izleme Momo'ya bildirilir; kayıt başarısızsa ve geri alınca bildirilmez", async () => {
  const seen: MomoMoment[] = [];
  const stop = onMomoMoment((m) => seen.push(m));
  await startAgain("m1", { season: 1, episode: 1 });
  await undoStartAgain("m1", { season: 2, episode: 8 });
  await finishAgain("m1");
  await restartAt("m2", { season: 1, episode: 0 });
  mockDb.respond("rpc:start_again", { error: { message: "ağ" } });
  await expect(startAgain("m1", { season: 1, episode: 1 })).rejects.toEqual({ message: "ağ" });
  stop();
  expect(seen).toEqual([
    { mediaId: "m1", kind: "in_progress", season: 1, episode: 1, again: true },
    { mediaId: "m1", kind: "completed", again: true },
    { mediaId: "m2", kind: "in_progress", season: 1, episode: 0, again: true },
  ]);
});
