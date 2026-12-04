import en from "@/locales/en";
import tr from "@/locales/tr";

type Tree = { [k: string]: string | Tree };

const isPlural = (v: Tree) => Object.keys(v).sort().join() === "one,other";

/** Yaprak anahtarları ve metinleri: "a.b.c" → metin. Çoğul ({one, other}) tek yaprak sayılır (Türkçede tekil yok). */
function leaves(node: Tree, prefix = ""): Map<string, string> {
  const out = new Map<string, string>();
  for (const [k, v] of Object.entries(node)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (typeof v === "string") out.set(key, v);
    else if (isPlural(v)) out.set(key, `${v.one} ${v.other}`);
    else for (const [kk, vv] of leaves(v, key)) out.set(kk, vv);
  }
  return out;
}

/** Metindeki değişken adları (tekrarsız, sıralı). */
const params = (s: string) => [...new Set([...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort();

describe("sözlükler", () => {
  const trLeaves = leaves(tr as unknown as Tree);
  const enLeaves = leaves(en as unknown as Tree);

  it("İngilizce sözlükte Türkçedeki her anahtar var", () => {
    const missing = [...trLeaves.keys()].filter((k) => !enLeaves.has(k));
    expect(missing).toEqual([]);
  });

  it("değişkenler ({name}, {count}…) iki dilde aynı", () => {
    const diff = [...trLeaves]
      .filter(([k]) => enLeaves.has(k))
      .filter(([k, v]) => params(v).join() !== params(enLeaves.get(k)!).join())
      .map(([k]) => k);
    expect(diff).toEqual([]);
  });

  it("Türkçede olmayan İngilizce anahtar yok", () => {
    const extra = [...enLeaves.keys()].filter((k) => !trLeaves.has(k));
    expect(extra).toEqual([]);
  });

  it("boş metin yok", () => {
    const empty = [...trLeaves, ...enLeaves].filter(([, v]) => v.trim() === "").map(([k]) => k);
    expect(empty).toEqual([]);
  });
});
