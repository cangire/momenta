import { assertEquals } from "jsr:@std/assert@1";
import { pausedNotice } from "./feedback-notice.ts";

Deno.test("tür etiketi ve kısaltılmış metin", () => {
  const n = pausedNotice("bug", "Uygulama\n\n  açılmıyor " + "x".repeat(300));
  assertEquals(n.title, "Hata · yapay zekâ kapalı, değerlendirilmedi");
  assertEquals(n.body.startsWith("Uygulama açılmıyor x"), true);
  assertEquals(n.body.length, 180);
});

Deno.test("bilinmeyen tür ve boş metin", () => {
  assertEquals(pausedNotice("weird", "  "), {
    title: "Geri bildirim · yapay zekâ kapalı, değerlendirilmedi",
    body: "(boş)",
  });
});
