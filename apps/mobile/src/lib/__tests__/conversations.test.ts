import type { ChatMessage, RecommendationThread } from "@momenta/shared";

import { buildTimeline, currentTopic, groupByPerson, isThreadVisible, mergeMessages } from "@/lib/conversations";

const thread = (id: string, other: string, createdAt: string, extra: Partial<RecommendationThread> = {}) =>
  ({
    id,
    direction: "received",
    createdAt,
    note: null,
    recReadAt: "x",
    other: { id: other, username: other, displayName: null, avatarUrl: null },
    media: { id: "m", type: "movie", title: "Film", posterUrl: null, year: null },
    list: null,
    lastMessage: null,
    unread: 0,
    ...extra,
  }) as RecommendationThread;
const msg = (id: string, recommendationId: string, createdAt: string) =>
  ({ id, recommendationId, createdAt, senderId: "o", body: id, readAt: null, meme: null }) as ChatMessage;

describe("groupByPerson", () => {
  it("aynı kişinin gelen ve gönderilen önerileri tek sohbette; okunmamışlar toplanır", () => {
    const got = groupByPerson([
      thread("r1", "ayse", "2026-12-01", { unread: 2, lastMessage: { body: "s", at: "2026-12-09", fromMe: false } }),
      thread("r2", "ayse", "2026-12-05", { recReadAt: null }),
      thread("r3", "ayse", "2026-12-02", { direction: "sent", recReadAt: null }),
      thread("r4", "mert", "2026-12-07"),
    ]);
    expect(got.map((c) => [c.other.id, c.unread, c.at])).toEqual([
      ["ayse", 3, "2026-12-09"],
      ["mert", 0, "2026-12-07"],
    ]);
    // Son hareket olan öneri önce: satırın önizlemesi ondan gelir.
    expect(got[0].threads.map((x) => x.id)).toEqual(["r1", "r2", "r3"]);
  });
});

describe("buildTimeline", () => {
  const threads = [thread("r2", "o", "2026-12-03"), thread("r1", "o", "2026-12-01")];

  it("öneriler ve mesajlar zaman sırasında; yanıt alıntısı kartın altında ve konu değişince", () => {
    const line = buildTimeline(threads, [
      msg("a", "r1", "2026-12-02"),
      msg("b", "r1", "2026-12-04"),
      msg("c", "r1", "2026-12-05"),
      msg("d", "r2", "2026-12-06"),
    ]);
    expect(line.map((x) => x.key)).toEqual(["r:r1", "a", "r:r2", "b", "c", "d"]);
    expect(line.map((x) => (x.kind === "message" ? (x.about?.id ?? null) : "-"))).toEqual([
      "-",
      "r1",
      "-",
      "r1",
      null,
      "r2",
    ]);
    expect(currentTopic(line)).toBe("r2");
  });

  it("aynı konuda Yanıtla ile yazılan mesaj yine alıntılar; mesaja yanıt öneriyi alıntılamaz", () => {
    const line = buildTimeline(threads, [
      msg("a", "r2", "2026-12-04"),
      { ...msg("b", "r2", "2026-12-05"), repliesRec: true },
      { ...msg("c", "r1", "2026-12-06"), replyTo: "z" },
    ]);
    expect(line.map((x) => (x.kind === "message" ? (x.about?.id ?? null) : "-"))).toEqual(["-", "-", "r2", "r2", null]);
    expect(currentTopic(line)).toBe("r1");
  });

  it("boş sohbette konu yok", () => expect(currentTopic([])).toBeNull());
});

it("mergeMessages yüklenirken gelen mesajı ekler, tekrarlamaz", () => {
  const got = mergeMessages([msg("a", "r", "1"), msg("c", "r", "3")], [msg("b", "r", "2"), msg("c", "r", "3")]);
  expect(got.map((m) => m.id)).toEqual(["a", "b", "c"]);
});

describe("silinen sohbet", () => {
  const clearedAt = "2026-12-05T00:00:00Z";
  it("sonradan mesaj ya da öneri gelmedikçe görünmez", () => {
    expect(isThreadVisible(thread("r", "o", "2026-12-01"))).toBe(true);
    expect(isThreadVisible(thread("r", "o", "2026-12-01", { clearedAt }))).toBe(false);
    expect(isThreadVisible(thread("r", "o", "2026-12-06", { clearedAt }))).toBe(true);
    const lastMessage = { body: "s", at: "2026-12-07", fromMe: false };
    expect(isThreadVisible(thread("r", "o", "2026-12-01", { clearedAt, lastMessage }))).toBe(true);
  });

  it("geri gelince eski öneri kartı ve mesajlar yok; yeni mesajın konusu yazar", () => {
    const items = buildTimeline(
      [thread("r1", "o", "2026-12-01", { clearedAt })],
      [msg("eski", "r1", "2026-12-02"), msg("yeni", "r1", "2026-12-06")],
    );
    expect(items.map((x) => x.key)).toEqual(["yeni"]);
    expect(items[0]).toMatchObject({ about: { id: "r1" } });
    expect(currentTopic(items)).toBe("r1");
  });
});

describe("önerisiz düz sohbet", () => {
  const plain = (extra: Partial<RecommendationThread> = {}) =>
    thread("d", "o", "2026-12-02", { media: null, ...extra });

  it("kartı ve öneri etiketi çıkmaz; yeni mesaj ona yazılır", () => {
    const items = buildTimeline([thread("r1", "o", "2026-12-01"), plain()], [msg("a", "d", "2026-12-03")]);
    expect(items.map((x) => x.key)).toEqual(["r:r1", "a"]);
    expect(items[1]).toMatchObject({ about: null });
    expect(currentTopic(items)).toBe("d");
  });

  it("hiç yazılmadıysa listede yok, yazılınca görünür", () => {
    expect(isThreadVisible(plain())).toBe(false);
    expect(isThreadVisible(plain({ lastMessage: { body: "s", at: "2026-12-03", fromMe: true } }))).toBe(true);
  });
});
