import { assert, assertEquals } from "jsr:@std/assert@1";

import { parsePoll } from "./poll-input.ts";

const id = (n: number) => `10000000-0000-0000-0000-00000000000${n}`;
const base = { question: " Hangisi? ", mediaIds: [id(1), id(2)], hours: 24 };

Deno.test("geçerli anket: soru kırpılır, akışa gider", () => {
  assertEquals(parsePoll({ ...base, followersOnly: true }), {
    question: "Hangisi?",
    mediaIds: [id(1), id(2)],
    hours: 24,
    groupId: null,
    followersOnly: true,
  });
});

Deno.test("sohbet anketinde takipçi seçeneği yok sayılır", () => {
  const p = parsePoll({ ...base, groupId: id(9), followersOnly: true });
  assert(!("error" in p));
  assertEquals(p.followersOnly, false);
});

Deno.test("aynı içerik iki kez sayılmaz; 2-6 dışı reddedilir", () => {
  assert("error" in parsePoll({ ...base, mediaIds: [id(1), id(1)] }));
  assert("error" in parsePoll({ ...base, mediaIds: [1, 2, 3, 4, 5, 6, 7].map(id) }));
  assert("error" in parsePoll({ ...base, mediaIds: "x" }));
});

Deno.test("bozuk soru, kimlik, süre ve sohbet reddedilir", () => {
  assert("error" in parsePoll({ ...base, question: " a " }));
  assert("error" in parsePoll({ ...base, question: "a".repeat(201) }));
  assert("error" in parsePoll({ ...base, mediaIds: [id(1), "abc"] }));
  assert("error" in parsePoll({ ...base, hours: 5 }));
  assert("error" in parsePoll({ ...base, groupId: "abc" }));
});
