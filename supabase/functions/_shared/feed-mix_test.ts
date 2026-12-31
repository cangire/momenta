import { assertEquals } from "jsr:@std/assert@1";
import { mixCorner, type MixItem, widenTopics } from "./feed-mix.ts";

const item = (publisher: string, topic: string, language = "tr"): MixItem => ({
  genres: [topic],
  metadata: { feed_source: publisher, language },
});
const many = (n: number, publisher: string, topic: string, language = "tr") =>
  Array.from({ length: n }, () => item(publisher, topic, language));
const firstFive = (items: MixItem[], topic: string) =>
  items.filter((i) => i.genres![0] === topic).slice(0, 5).map((i) => i.metadata.feed_source);

Deno.test("mixCorner: iki Türkçe yayın konuyu doldurmaz, üçüncü yer yabancı yayına kalır", () => {
  const out = mixCorner([...many(5, "evrim", "Bilim"), ...many(5, "mat", "Bilim"), ...many(3, "quanta", "Bilim", "en")], "tr");
  assertEquals(firstFive(out, "Bilim"), ["evrim", "mat", "evrim", "mat", "quanta"]);
  assertEquals(out.length, 13);
});

Deno.test("mixCorner: Türkçe yayın yeterliyse yayınlar sırayla, Türkçeler önde", () => {
  const out = mixCorner(
    [...many(3, "quanta", "Bilim", "en"), ...many(5, "evrim", "Bilim"), ...many(5, "sarkac", "Bilim"), ...many(5, "mat", "Bilim")],
    "tr",
  );
  assertEquals(firstFive(out, "Bilim"), ["evrim", "sarkac", "mat", "evrim", "sarkac"]);
});

Deno.test("widenTopics: üçten az yayını olan konu yakın konuya katılır, yeterli olan kalır", () => {
  const topics = (items: MixItem[]) => [...new Set(widenTopics(items).map((i) => i.genres![0]))];
  const politics = ["perspektif", "daktilo", "jacobin"].map((p) => item(p, "Siyaset"));
  assertEquals(topics([...many(5, "bianet", "Toplum"), ...politics]), ["Siyaset"]);
  assertEquals(topics([...["bianet", "a", "b"].map((p) => item(p, "Toplum")), ...politics]), ["Toplum", "Siyaset"]);
  // İngilizce köşe: Jacobin tek başına kalmaz, Aeon ile aynı konuda.
  assertEquals(topics([item("jacobin", "Siyaset", "en"), item("aeon", "Fikir", "en")]), ["Fikir"]);
});

Deno.test("mixCorner: başka yayın yoksa yazılar yine de görünür; konuların sırası korunur", () => {
  const out = mixCorner([item("a", "Bilim"), item("b", "Fikir"), item("a", "Bilim"), item("a", "Bilim")], "tr");
  assertEquals(out.map((i) => i.genres![0]), ["Bilim", "Fikir", "Bilim", "Bilim"]);
  assertEquals(mixCorner([]), []);
});
