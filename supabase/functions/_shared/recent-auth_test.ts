import { assertEquals } from "jsr:@std/assert@1";

import { lastAuthAt } from "./recent-auth.ts";

function jwt(payload: unknown) {
  const b64 = btoa(JSON.stringify(payload)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return `x.${b64}.sig`;
}

Deno.test("lastAuthAt: amr içindeki en yeni zaman", () => {
  const token = jwt({ amr: [{ method: "password", timestamp: 100 }, { method: "otp", timestamp: 250 }] });
  assertEquals(lastAuthAt(token), 250);
});

Deno.test("lastAuthAt: amr yoksa ya da token bozuksa null", () => {
  assertEquals(lastAuthAt(jwt({ sub: "u" })), null);
  assertEquals(lastAuthAt("bozuk"), null);
});
