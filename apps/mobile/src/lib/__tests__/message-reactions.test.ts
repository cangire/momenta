import {
  REACTIONS,
  getReactions,
  groupReactions,
  reactToMessage,
  type ReactionValue,
  withReaction,
  withoutReaction,
} from "@/lib/message-reactions";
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
    data: [{ id: "1", message_id: null, group_message_id: "g", user_id: "a", emoji: "👍" }],
  });
  expect(await getReactions(true, ["grup"])).toEqual([r("1", "a", "👍", "g")]);
  expect(mockDb.call("from:message_reactions").args("in")).toEqual([["message.group_id", ["grup"]]]);
  await getReactions(false, ["r1", "r2"]);
  expect(mockDb.call("from:message_reactions", 1).args("in")).toEqual([["message.recommendation_id", ["r1", "r2"]]]);
});

it("tepki sunucuya yazılır, hata yukarı çıkar", async () => {
  mockDb.respond("rpc:react_message", { data: "id" }, { error: { message: "x" } });
  expect(await reactToMessage("m", true, "👍")).toBe("id");
  expect(mockDb.call("rpc:react_message").first("rpc")).toEqual({
    p_id: "m",
    p_group: true,
    p_emoji: "👍",
    p_sticker: null,
  });
  await expect(reactToMessage("m", true, null)).rejects.toEqual({ message: "x" });
});

it("uygulamadaki tepkiler sunucunun kabul ettikleriyle aynı", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const fs = require("fs") as { readFileSync: (p: string, e: string) => string };
  const sql = fs.readFileSync(
    `${__dirname}/../../../../../supabase/migrations/20261226150000_message_reactions.sql`,
    "utf8",
  );
  const allowed = sql.match(/emoji in \(([^)]*)\)/)![1];
  expect(allowed.split(", ").map((x) => x.slice(1, -1))).toEqual(REACTIONS);
});

it("çıkartma ayrı alanda gider", async () => {
  await reactToMessage("m", false, sticker);
  expect(mockDb.call("rpc:react_message").first("rpc")).toMatchObject({ p_emoji: null, p_sticker: sticker });
});
