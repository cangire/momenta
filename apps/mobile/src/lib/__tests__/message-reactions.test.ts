import {
  REACTIONS,
  getReactions,
  groupReactions,
  reactToMessage,
  type ReactionValue,
  withReaction,
  withoutReaction,
} from "@/lib/message-reactions";
import { REACTION_EMOJIS, searchReactions } from "@/lib/reaction-emojis";
import { countUse, quickReactions } from "@/lib/reaction-use";
import { createSupabaseMock } from "@/test-utils/supabase-mock";

declare const __dirname: string;
const mockDb = createSupabaseMock();
jest.mock("@/lib/supabase", () => ({
  get supabase() {
    return mockDb.supabase;
  },
}));

const r = (id: string, userId: string, value: ReactionValue, messageId = "m") => ({ id, messageId, userId, value });

const sticker = { kind: "sticker" as const, slug: "kedi", url: "https://static.klipy.com/a.webp", width: 1, height: 1 };

beforeEach(() => mockDb.reset());

it("kişi başına mesajda tek tepki", () => {
  const list = withReaction([r("1", "a", "😂"), r("2", "b", "😂")], r("1", "a", "🔥"));
  expect(list).toEqual([r("2", "b", "😂"), r("1", "a", "🔥")]);
  expect(withoutReaction(list, "m", "b")).toEqual([r("1", "a", "🔥")]);
});

it("aynı tepkiler toplanır, çok verilen önce", () => {
  expect(groupReactions([r("1", "a", "🔥"), r("2", "b", "😂"), r("3", "c", "😂")])).toEqual([
    { value: "😂", userIds: ["b", "c"] },
    { value: "🔥", userIds: ["a"] },
  ]);
  // Çıkartma adresiyle eşleşir.
  expect(groupReactions([r("1", "a", { ...sticker }), r("2", "b", { ...sticker })])).toEqual([
    { value: sticker, userIds: ["a", "b"] },
  ]);
});

it("sohbetin tepkilerini kendi tablosundan süzer", async () => {
  mockDb.respond("from:message_reactions", {
    data: [{ id: "1", target_id: "g", user_id: "a", emoji: "👍", sticker: null }],
  });
  expect(await getReactions(true, ["grup"])).toEqual([r("1", "a", "👍", "g")]);
  expect(mockDb.call("from:message_reactions").args("in")).toEqual([["message.group_id", ["grup"]]]);
  await getReactions(false, ["r1", "r2"]);
  expect(mockDb.call("from:message_reactions", 1).args("in")).toEqual([["message.recommendation_id", ["r1", "r2"]]]);
  // Öneri kartlarına verilenler.
  expect(mockDb.call("from:message_reactions", 2).args("in")).toEqual([["recommendation_id", ["r1", "r2"]]]);
});

it("tepki sunucuya yazılır, hata yukarı çıkar", async () => {
  mockDb.respond("rpc:react_message", { data: "id" }, { error: { message: "x" } });
  expect(await reactToMessage("m", "group", "👍")).toBe("id");
  expect(mockDb.call("rpc:react_message").first("rpc")).toEqual({
    p_id: "m",
    p_kind: "group",
    p_emoji: "👍",
    p_sticker: null,
  });
  await expect(reactToMessage("m", "group", null)).rejects.toEqual({ message: "x" });
});

it("uygulamadaki emojiler sunucunun kabul ettikleriyle aynı", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const fs = require("fs") as { readFileSync: (p: string, e: string) => string };
  const sql = fs.readFileSync(
    `${__dirname}/../../../../../supabase/migrations/20261226150000_message_reactions.sql`,
    "utf8",
  );
  const allowed = sql.match(/emoji in \(([^)]*)\)/)![1].match(/'[^']+'/g)!;
  expect(allowed.map((x) => x.slice(1, -1))).toEqual(REACTION_EMOJIS.map(([e]) => e));
  expect(REACTIONS.every((e) => REACTION_EMOJIS.some(([x]) => x === e))).toBe(true);
});

it("çıkartma ayrı alanda gider", async () => {
  await reactToMessage("m", "recommendation", sticker);
  expect(mockDb.call("rpc:react_message").first("rpc")).toMatchObject({
    p_kind: "recommendation",
    p_emoji: null,
    p_sticker: sticker,
  });
});

it("emoji araması Türkçe harfsiz ve İngilizce de bulur", () => {
  expect(searchReactions("")).toHaveLength(REACTION_EMOJIS.length);
  expect(searchReactions("alkış")).toEqual(["👏"]);
  expect(searchReactions("ALKIS")).toEqual(["👏"]);
  expect(searchReactions("popcorn")).toEqual(["🍿"]);
  expect(searchReactions("mor kalp")).toEqual(["💜"]);
  expect(searchReactions("qqq")).toEqual([]);
});

it("sık kullanılan tepkiler önce, kalan yerlerde varsayılanlar", () => {
  expect(quickReactions([])).toEqual(REACTIONS);
  let uses = countUse([], "🍿", 1);
  uses = countUse(uses, "👏", 2);
  uses = countUse(uses, sticker, 3);
  uses = countUse(uses, "👏", 4);
  expect(quickReactions(uses)).toEqual(["👏", sticker, "🍿", "❤️", "😂", "👍", "😮"]);
});
