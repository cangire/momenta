import type { MemeLayer } from "@/components/meme-canvas";
import { applyMemeAiOps, type MemeAiOp } from "@/lib/meme-ai";

jest.mock("@/lib/supabase", () => ({ supabase: { functions: { invoke: jest.fn() } } }));

const op = (o: Partial<MemeAiOp> & Pick<MemeAiOp, "type">): MemeAiOp => ({
  id: null,
  text: null,
  x: null,
  y: null,
  w: null,
  h: null,
  size: null,
  rotation: null,
  color: null,
  boxed: null,
  bubble: null,
  anim: null,
  ...o,
});
const layer = (id: string, x = 0.5, y = 0.5): MemeLayer => ({
  id,
  kind: "sticker",
  text: "🐱",
  x,
  y,
  size: 0.16,
  rotation: 0,
});
let n = 0;
const newId = () => `n${++n}`;
const run = (ops: MemeAiOp[], layers: MemeLayer[]) => applyMemeAiOps(ops, { layers, region: null }, newId);

beforeEach(() => {
  n = 0;
});

it("kedi ekle: emoji çıkartması verilen yere eklenir", () => {
  const out = run([op({ type: "add_sticker", text: "🐱", x: 0.8, y: 0.7, size: 0.18 })], []);
  expect(out.layers).toEqual([expect.objectContaining({ kind: "sticker", text: "🐱", x: 0.8, y: 0.7, size: 0.18 })]);
  expect(out.selected).toBe("n1");
});

it("çoğalt: kopya yeni kimlikle, yer verilmezse biraz kayık eklenir", () => {
  const out = run([op({ type: "duplicate", id: "a" })], [layer("a", 0.5, 0.5)]);
  expect(out.layers).toHaveLength(2);
  expect(out.layers[1]).toEqual(expect.objectContaining({ id: "n1", text: "🐱", x: 0.58, y: 0.58 }));
  const placed = run([op({ type: "duplicate", id: "a", x: 0.2, y: 0.3 })], [layer("a")]);
  expect(placed.layers[1]).toEqual(expect.objectContaining({ x: 0.2, y: 0.3 }));
});

it("öne / arkaya al: katman sırası değişir", () => {
  const ls = [layer("a"), layer("b"), layer("c")];
  expect(run([op({ type: "front", id: "a" })], ls).layers.map((l) => l.id)).toEqual(["b", "c", "a"]);
  expect(run([op({ type: "back", id: "c" })], ls).layers.map((l) => l.id)).toEqual(["c", "a", "b"]);
});

it("olmayan katmana yapılan adım ve tanınmayan adım yok sayılır", () => {
  const ls = [layer("a")];
  const out = run(
    [op({ type: "front", id: "x" }), op({ type: "duplicate", id: "x" }), op({ type: "zoom" as MemeAiOp["type"] })],
    ls,
  );
  expect(out.layers.map((l) => l.id)).toEqual(["a"]);
});
