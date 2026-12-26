import { assertEquals, assertRejects } from "jsr:@std/assert@1";
import { allRows } from "./all-rows.ts";

const source = (n: number, calls: [number, number][]) => (from: number, to: number) => {
  calls.push([from, to]);
  // Sunucu istenenden bağımsız olarak en çok 1000 satır verir.
  const data = Array.from({ length: n }, (_, i) => i).slice(from, Math.min(to + 1, from + 1000));
  return Promise.resolve({ data, error: null });
};

Deno.test("allRows: 1000'den fazla satır sayfa sayfa, atlamadan okunur", async () => {
  const calls: [number, number][] = [];
  const rows = await allRows(source(2300, calls));
  assertEquals(rows.length, 2300);
  assertEquals(new Set(rows).size, 2300);
  assertEquals(calls, [[0, 999], [1000, 1999], [2000, 2999]]);
});

Deno.test("allRows: tam 1000'de bir kez daha bakar, üst sınırı aşmaz, hatayı yutmaz", async () => {
  const calls: [number, number][] = [];
  assertEquals((await allRows(source(1000, calls))).length, 1000);
  assertEquals(calls.length, 2);
  assertEquals((await allRows(source(9000, []), 1500)).length, 1500);
  await assertRejects(() => allRows(() => Promise.resolve({ data: null, error: new Error("x") })));
});
