import { scanDir, scanNestedDir, scanNestedSource, scanSource } from "@/test-utils/a11y-scan";

// Testin bulunduğu klasörün bir üstü: src.
declare const __dirname: string;
const ROOT = __dirname.replace(/\/__tests__$/, "");
const where = (list: { file: string; line: number }[]) => list.map((x) => `${x.file}:${x.line}`).join("\n");

describe("erişilebilirlik koruması", () => {
  it("yalnızca simge / resim içeren her düğmenin ekran okuyucu etiketi var", () => {
    // Başarısız olursa: düğmeye accessibilityLabel ekle (metin locales/*/common.ts → a11y).
    expect(where(scanDir(ROOT))).toBe("");
  });

  it("içinde başka düğme olan düğme yok (iOS'ta içtekiler VoiceOver'dan gizlenir)", () => {
    // Başarısız olursa: pencere arka planına accessible={false} + onAccessibilityEscape; satırdaki ikinci işlem
    // için accessibilityActions.
    expect(where(scanNestedDir(ROOT))).toBe("");
  });
});

describe("tarayıcı", () => {
  const scan = (body: string) => scanSource("a.tsx", `const A = () => (<View>${body}</View>);`);
  const nested = (body: string) => scanNestedSource("a.tsx", `const A = () => (<View>${body}</View>);`);

  it("etiketsiz simge düğmesini bulur, simge adını verir", () => {
    expect(scan(`<Pressable onPress={f}><Ionicons name="close" size={20} /></Pressable>`)).toEqual([
      { file: "a.tsx", line: 1, icon: "close" },
    ]);
    expect(scan(`<Pressable onPress={f}>{on ? <Ionicons name="heart" /> : null}</Pressable>`)).toHaveLength(1);
    expect(scan(`<Pressable onPress={f}><Image source={u} /></Pressable>`)).toHaveLength(1);
  });

  it("yazısı, etiketi ya da bilinmeyen bileşeni olanı işaretlemez", () => {
    expect(scan(`<Pressable onPress={f}><Ionicons name="add" /><Text>Ekle</Text></Pressable>`)).toEqual([]);
    expect(scan(`<Pressable onPress={f} accessibilityLabel="Kapat"><Ionicons name="close" /></Pressable>`)).toEqual([]);
    expect(scan(`<Pressable onPress={f}><MediaRow item={i} /></Pressable>`)).toEqual([]);
    expect(scan(`<Pressable onPress={f}>{label}</Pressable>`)).toEqual([]);
  });

  it("iç içe düğmeyi bulur; accessible={false} ya da eylem varsa geçer", () => {
    expect(nested(`<Pressable onPress={f}><Pressable onPress={g}><Text>x</Text></Pressable></Pressable>`)).toHaveLength(
      1,
    );
    expect(nested(`<Pressable accessible={false}><Pressable onPress={g} /></Pressable>`)).toEqual([]);
    expect(nested(`<Pressable accessibilityActions={[a]}>{x ? <Pressable onPress={g} /> : null}</Pressable>`)).toEqual(
      [],
    );
  });
});
