import { assertEquals } from "jsr:@std/assert@1";
import { creationLinkError as sharedCreationLinkError } from "../../../packages/shared/src/index.ts";
import { creationLinkError } from "./creation-link.ts";

// Sunucu kuralı istemcidekiyle aynı olmalı (biri değişip öteki unutulursa istemci geçirir, sunucu reddeder).
const KINDS = ["article", "book", "film", "series", "animation", "game", "music", "bilinmeyen"];
const URLS = [
  "",
  "   ",
  "http://youtube.com/x",
  "çöp",
  "https://localhost/x",
  "https://127.0.0.1/x",
  "https://www.youtube.com/watch?v=x",
  "https://m.youtube.com/watch?v=x",
  "https://youtu.be/x",
  "https://vimeo.com/1",
  "https://youtube.com.evil.com/x",
  "https://store.steampowered.com/app/1",
  "https://dev.itch.io/oyun",
  "https://open.spotify.com/track/1",
  "https://spotify.link/abc",
  "https://blog.example.com/yazi",
];

for (const lang of ["tr", "en"] as const) {
  Deno.test(`creationLinkError (${lang}): istemciyle (packages/shared) aynı karar ve mesaj`, () => {
    for (const kind of KINDS) {
      for (const url of URLS) {
        assertEquals(creationLinkError(kind, url, lang), sharedCreationLinkError(kind, url, lang), `${kind} ${url}`);
      }
    }
  });
}

Deno.test("creationLinkError: film için video sitesi zorunlu", () => {
  assertEquals(creationLinkError("film", "https://youtu.be/x", "tr"), null);
  assertEquals(
    creationLinkError("film", "https://example.com", "tr"),
    "Fragman ya da video için YouTube veya Vimeo bağlantısı ekle.",
  );
});
