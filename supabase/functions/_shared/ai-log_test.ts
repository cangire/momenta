import { assertAlmostEquals } from "jsr:@std/assert@1";
import { aiCost } from "./ai-log.ts";

Deno.test("aiCost: Opus 5.5 giriş + çıkış", () => {
  // 1M giriş ($4) + 100k çıkış ($2)
  assertAlmostEquals(aiCost("claude-opus-5-5", { input_tokens: 1_000_000, output_tokens: 100_000 }), 6, 1e-9);
});

Deno.test("aiCost: Haiku 5.5 önbellek okuma dahil", () => {
  // 10k giriş ($0.001) + 2k çıkış ($0.001) + 50k önbellek okuma ($0.0005)
  assertAlmostEquals(
    aiCost("claude-haiku-5-5", { input_tokens: 10_000, output_tokens: 2_000, cache_read_input_tokens: 50_000 }),
    0.0025,
    1e-9,
  );
});

Deno.test("aiCost: bilinmeyen model Opus fiyatıyla, kullanım yoksa 0", () => {
  assertAlmostEquals(aiCost("x", { input_tokens: 1_000_000 }), 4, 1e-9);
  assertAlmostEquals(aiCost("claude-opus-5-5", null), 0, 1e-9);
});
