import { assertEquals } from "jsr:@std/assert@1";

import { parseAttachment } from "./comment-attachment.ts";

const gif = { kind: "gif", slug: "x", url: "https://static.klipy.com/ii/a/b.webp", width: 320, height: 200 };
const memeId = "10000000-0000-0000-0000-000000000001";

Deno.test("ek yoksa boş, geçerli GIF ve anlık kabul edilir", () => {
  assertEquals(parseAttachment({}), { gif: null, memeId: null });
  assertEquals(parseAttachment({ gif: { ...gif, extra: 1 } }), { gif: gif as never, memeId: null });
  assertEquals(parseAttachment({ memeId }), { gif: null, memeId });
});

Deno.test("başka adresten görsel, bilinmeyen tür, iki ek ve bozuk kimlik reddedilir", () => {
  assertEquals(parseAttachment({ gif: { ...gif, url: "https://evil.com/a.gif" } }), null);
  assertEquals(parseAttachment({ gif: { ...gif, url: "https://static.klipy.com.evil.com/a.gif" } }), null);
  assertEquals(parseAttachment({ gif: { ...gif, kind: "video" } }), null);
  assertEquals(parseAttachment({ gif, memeId }), null);
  assertEquals(parseAttachment({ memeId: "x" }), null);
});

Deno.test("bozuk ölçü 1 sayılır", () => {
  assertEquals(parseAttachment({ gif: { ...gif, width: "a", height: 0 } })?.gif?.width, 1);
});
