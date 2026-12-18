import { assertEquals } from "jsr:@std/assert@1";
import { creatorActive } from "./membership.ts";

const NOW = Date.parse("2026-12-18T12:00:00Z");

Deno.test("creatorActive: üyelik yoksa kapalı", () => {
  assertEquals(creatorActive(null, NOW), false);
  assertEquals(creatorActive({ creator_until: null, creator_comp_until: null }, NOW), false);
});

Deno.test("creatorActive: satın alma ya da hediye süresi gelecekteyse açık", () => {
  assertEquals(creatorActive({ creator_until: "2027-01-18T12:00:00Z" }, NOW), true);
  assertEquals(creatorActive({ creator_until: "2026-11-01T00:00:00Z", creator_comp_until: "2027-02-01T00:00:00Z" }, NOW), true);
});

Deno.test("creatorActive: süresi geçmiş üyelik kapalı", () => {
  assertEquals(creatorActive({ creator_until: "2026-12-17T00:00:00Z", creator_comp_until: null }, NOW), false);
});
