import { assertEquals } from "jsr:@std/assert@1";
import { moderate, verdictOf } from "./moderation.ts";

Deno.test("model reddederse metin engellenir", () => {
  assertEquals(verdictOf("refusal", null), { allowed: false, reason: "Bu metin topluluk kurallarına uymuyor." });
});

Deno.test("izin verilen metinde gerekçe boş kalır", () => {
  assertEquals(verdictOf("end_turn", { allowed: true, reason: "gereksiz" }), { allowed: true, reason: "" });
});

Deno.test("engellenen metinde modelin gerekçesi, boşsa genel açıklama", () => {
  assertEquals(verdictOf("end_turn", { allowed: false, reason: "Hakaret içeriyor." }), {
    allowed: false,
    reason: "Hakaret içeriyor.",
  });
  assertEquals(verdictOf("end_turn", { allowed: false, reason: "  " }), {
    allowed: false,
    reason: "Bu metin topluluk kurallarına uymuyor.",
  });
});

Deno.test("yanıt okunamazsa yayına izin verilir (fail-open)", () => {
  assertEquals(verdictOf("end_turn", null), { allowed: true, reason: "" });
  assertEquals(verdictOf(undefined, undefined), { allowed: true, reason: "" });
});

Deno.test("boş metin modele gitmeden geçer", async () => {
  assertEquals(await moderate("   "), { allowed: true, reason: "" });
});
