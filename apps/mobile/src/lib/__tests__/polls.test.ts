import { t } from "@/lib/i18n";
import { getLibraryEntry, saveLibraryEntry } from "@/lib/library";
import {
  getPoll,
  planWinner,
  pollPercent,
  pollTimeLeft,
  pollWinners,
  votePoll,
  type Poll,
  pollScope,
} from "@/lib/polls";
import { supabase } from "@/lib/supabase";

jest.mock("@/lib/supabase", () => ({ supabase: { rpc: jest.fn() } }));
jest.mock("@/lib/library", () => ({ getLibraryEntry: jest.fn(), saveLibraryEntry: jest.fn() }));

const rpc = supabase.rpc as unknown as jest.Mock;
const option = (id: string, votes: number | null) => ({
  id,
  type: "movie" as const,
  title: id,
  posterUrl: null,
  year: null,
  votes,
  voters: [],
});
const poll = (p: Partial<Poll> = {}): Poll => ({
  id: "p1",
  postId: null,
  groupId: "g1",
  userId: "u1",
  question: "Hangisi?",
  closesAt: new Date(Date.now() + 72 * 3_600_000).toISOString(),
  closed: false,
  mine: null,
  revealed: true,
  total: 3,
  options: [option("a", 2), option("b", 1)],
  ...p,
});

beforeEach(() => jest.clearAllMocks());

it("aynı anda istenen anketler tek istekte; bulunmayan null", async () => {
  rpc.mockResolvedValue({ data: [poll(), poll({ id: "p2", postId: "post2" })], error: null });
  const [a, b, c] = await Promise.all([
    getPoll({ pollId: "p1" }),
    getPoll({ postId: "post2" }),
    getPoll({ postId: "yok" }),
  ]);
  expect(rpc).toHaveBeenCalledTimes(1);
  expect(rpc).toHaveBeenCalledWith("poll_cards", { p_polls: ["p1"], p_posts: ["post2", "yok"] });
  expect([a?.id, b?.id, c]).toEqual(["p1", "p2", null]);
});

it("istek başarısızsa reddeder", async () => {
  rpc.mockResolvedValue({ data: null, error: new Error("ağ") });
  await expect(getPoll({ pollId: "p1" })).rejects.toThrow("ağ");
  await expect(votePoll("p1", "a")).rejects.toThrow("ağ");
});

it("kazanan yalnızca bitince; eşitlikte hepsi, oy yoksa hiçbiri", () => {
  expect(pollWinners(poll())).toEqual([]);
  expect(pollWinners(poll({ closed: true })).map((o) => o.id)).toEqual(["a"]);
  expect(pollWinners(poll({ closed: true, options: [option("a", 1), option("b", 1)] }))).toHaveLength(2);
  expect(pollWinners(poll({ closed: true, total: 0, options: [option("a", 0), option("b", 0)] }))).toEqual([]);
});

it("yüzde ve kalan süre", () => {
  const p = poll();
  expect(pollPercent(p, p.options[0])).toBe(67);
  expect(pollPercent(poll({ total: 0 }), option("a", 0))).toBe(0);
  const left = (h: number) => pollTimeLeft(poll({ closesAt: new Date(Date.now() + h * 3_600_000).toISOString() }));
  expect(left(72)).toBe(t("poll.daysLeft", { count: 3 }));
  expect(left(4.5)).toBe(t("poll.hoursLeft", { count: 5 }));
  expect(left(0.4)).toBe(t("poll.minutesLeft", { count: 24 }));
  expect(left(-1)).toBe(t("poll.closed"));
});

it("kazananı eklerken var olan kayda dokunmaz", async () => {
  jest.mocked(getLibraryEntry).mockResolvedValueOnce({ status: "completed" } as never);
  expect(await planWinner("me", "a")).toBe(false);
  expect(saveLibraryEntry).not.toHaveBeenCalled();
  jest.mocked(getLibraryEntry).mockResolvedValueOnce(null);
  expect(await planWinner("me", "a")).toBe(true);
  expect(saveLibraryEntry).toHaveBeenCalledWith("me", "a", { status: "planned", rating: null });
});

describe("pollScope", () => {
  const watch = ["movie", "tv", "anime", "youtube"];
  const read = ["book", "novel", "manga", "comic", "article"];
  const listen = ["music", "podcast", "audiobook"];
  it.each([
    ["Hangisini izleyelim?", watch, []],
    ["BU AKŞAM NE İZLESEK", watch, []],
    ["Which movie tonight?", watch, ["movie"]],
    ["Hangi diziye başlayalım", watch, ["tv"]],
    ["Sıradaki kitabımız", read, ["book"]],
    ["Hangi çizgi romanı okuyalım", read, ["comic"]],
    ["Hangi oyunu oynasak", ["game"], ["game"]],
    ["Yolda ne dinleyelim", listen, []],
    ["Hangi sesli kitabı dinleyelim", listen, ["audiobook"]],
    ["Kitap mı film mi?", [...watch, ...read], ["movie", "book"]],
  ])("%s", (q, all, focus) => expect(pollScope(q)).toEqual({ all, focus }));

  it.each(["", "Okulda ne yapalım?", "Nerede dinlenelim?", "Romantik bir şey", "Which playlist?"])(
    "konu anlaşılmaz: %s",
    (q) => expect(pollScope(q)).toEqual({ all: [], focus: [] }),
  );
});
