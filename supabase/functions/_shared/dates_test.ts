import { assertEquals } from "jsr:@std/assert@1";
import { dayTr } from "./dates.ts";

Deno.test("dayTr: gece yarısı Türkiye saatine göre döner", () => {
  assertEquals(dayTr(Date.parse("2026-12-27T20:59:00Z")), "2026-12-27");
  assertEquals(dayTr(Date.parse("2026-12-27T21:00:00Z")), "2026-12-28");
});
