import type { MemeLayer } from "@/components/meme-canvas";
import { klipyRemixParams, layersToOverlays, MAX_OVERLAYS } from "@/lib/gif-remix";

jest.mock("@/components/meme-canvas", () => ({}));

const layer = (p: Partial<MemeLayer>): MemeLayer => ({
  id: "l",
  kind: "text",
  x: 0.5,
  y: 0.5,
  size: 0.1,
  rotation: 0,
  ...p,
});

describe("layersToOverlays", () => {
  it("yazı, çıkartma ve balonu sürekli oynayan katmana çevirir", () => {
    const out = layersToOverlays([
      layer({ kind: "text", text: "Selam", rotation: 12.6, boxed: true }),
      layer({ kind: "sticker", text: "🔥" }),
      layer({ kind: "bubble", text: "Ne?", bubble: "wow" as MemeLayer["bubble"], anim: "pulse" as MemeLayer["anim"] }),
    ]);
    expect(out.map((o) => o.kind)).toEqual(["text", "sticker", "bubble"]);
    expect(out[0]).toMatchObject({ text: "Selam", rotation: 13, boxed: true, start: 0, end: 0 });
    expect(out[2]).toMatchObject({ bubble: "wow", anim: "pulse" });
  });

  it("fotoğraf katmanını almaz", () => {
    expect(layersToOverlays([layer({ kind: "image", uri: "file://x.png" })])).toEqual([]);
  });

  it("sınırdan fazlasını keser", () => {
    const many = Array.from({ length: MAX_OVERLAYS + 3 }, (_, i) => layer({ id: String(i), text: String(i) }));
    expect(layersToOverlays(many)).toHaveLength(MAX_OVERLAYS);
  });
});

describe("klipyRemixParams", () => {
  const url = "https://static.klipy.com/ii/abc/1.gif";

  it("KLIPY memesinde aynı GIF'in parametrelerini döndürür", () => {
    expect(klipyRemixParams({ scene: "klipy:dance-cat", imageUrl: url, aspect: 1.5 })).toEqual({
      gifSlug: "dance-cat",
      gifUrl: url,
      gifAspect: "1.5",
      gifQuery: "",
    });
  });

  it("KLIPY olmayan memede null", () => {
    expect(klipyRemixParams({ scene: "https://x/y.jpg", imageUrl: "https://x/y.jpg", aspect: 1 })).toBeNull();
    expect(klipyRemixParams({ scene: null, imageUrl: url, aspect: 1 })).toBeNull();
  });

  it("sahne KLIPY ama adres değilse (kopya) null", () => {
    expect(klipyRemixParams({ scene: "klipy:x", imageUrl: "https://cdn.example.com/x.gif", aspect: 1 })).toBeNull();
  });
});
