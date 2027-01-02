import { assertEquals } from "jsr:@std/assert@1";
import { reached } from "./momo-reached.ts";

const at = (status: string, season: number | null = null, episode: number | null = null) => ({
  status,
  progress_season: season,
  progress_episode: episode,
});
const ask = (kind: "in_progress" | "progress" | "completed", season = 0) => ({ kind, season });

Deno.test("kütüphanede olmayan ya da durumu tutmayan eser için söz yok", () => {
  assertEquals(reached(ask("completed"), null, null), false);
  assertEquals(reached(ask("completed"), at("in_progress"), null), false);
  assertEquals(reached(ask("in_progress"), at("planned"), null), false);
  assertEquals(reached(ask("in_progress"), at("in_progress"), null), true);
  assertEquals(reached(ask("completed"), at("completed"), null), true);
});

Deno.test("sezon sonu: o sezon var ve bitmiş olmalı", () => {
  assertEquals(reached(ask("progress", 1), at("in_progress", 1, 9), [10, 8]), false);
  assertEquals(reached(ask("progress", 1), at("in_progress", 1, 10), [10, 8]), true);
  assertEquals(reached(ask("progress", 1), at("in_progress", 2, 1), [10, 8]), true);
  assertEquals(reached(ask("progress", 2), at("in_progress", 2, 7), [10, 8]), false);
  assertEquals(reached(ask("progress", 3), at("in_progress", 9, 99), [10, 8]), false);
  assertEquals(reached(ask("progress", 1), at("in_progress", 1, 10), null), false);
});

Deno.test("çok uzun eserde 250 bölüm geçilmiş olmalı; önceki sezonlar sayılır", () => {
  assertEquals(reached(ask("progress"), at("in_progress", 1, 249), null), false);
  assertEquals(reached(ask("progress"), at("in_progress", 1, 250), null), true);
  assertEquals(reached(ask("progress"), at("in_progress", 2, 51), [199, 100]), true);
  assertEquals(reached(ask("progress"), at("planned", 1, 300), null), false);
});
