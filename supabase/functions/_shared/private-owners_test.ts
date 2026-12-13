import { assertEquals } from "jsr:@std/assert@1";
import { hiddenPrivateOwners } from "./private-owners.ts";

Deno.test("gizli hesap, takip edilmiyorsa kapalı", () => {
  assertEquals([...hiddenPrivateOwners(["a", "b"], ["b"], "me")], ["a"]);
});

Deno.test("kendi gizli hesabın sana açık", () => {
  assertEquals(hiddenPrivateOwners(["me"], [], "me").size, 0);
});

Deno.test("gizli hesap yoksa hiçbir şey kapanmaz", () => {
  assertEquals(hiddenPrivateOwners([], ["x"], "me").size, 0);
});
