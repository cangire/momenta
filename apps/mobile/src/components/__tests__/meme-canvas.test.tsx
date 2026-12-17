import { fireEvent, render, screen } from "@testing-library/react-native";

import { MemeCanvas, pinchLayer, type MemeLayer } from "@/components/meme-canvas";

// Animasyonlar (reanimated) testte yüklenmiyor: içeriği olduğu gibi çiz.
jest.mock("@/components/fx-layer", () => ({
  FxAnim: ({ children }: { children: unknown }) => children,
  FxBubble: () => null,
}));

const layer: MemeLayer = {
  id: "L1",
  kind: "sticker",
  text: "🔥",
  x: 0.5,
  y: 0.5,
  size: 0.2,
  rotation: 0,
} as MemeLayer;

async function setup(selected: string | null, layers: MemeLayer[] = [layer]) {
  const onDelete = jest.fn();
  const onGesture = jest.fn();
  const onSelect = jest.fn();
  const onEdit = jest.fn();
  const onChange = jest.fn();
  await render(
    <MemeCanvas
      aspect={1}
      layers={layers}
      selected={selected}
      onSelect={onSelect}
      onChange={onChange}
      onDelete={onDelete}
      onGesture={onGesture}
      onEdit={onEdit}
    />,
  );
  // Tuvalin boyutu ölçülünce katmanlar çizilir.
  await fireEvent(screen.getByTestId("meme-canvas"), "layout", {
    nativeEvent: { layout: { width: 300, height: 300 } },
  });
  return { onDelete, onGesture, onSelect, onEdit, onChange };
}

it("seçili katmanın köşesindeki × ile silinir; seçili değilse × yok", async () => {
  const { onDelete } = await setup("L1");
  await fireEvent.press(screen.getByTestId("layer-delete"));
  expect(onDelete).toHaveBeenCalledWith("L1");
});

it("seçili değilken × görünmez", async () => {
  await setup(null);
  expect(screen.queryByTestId("layer-delete")).toBeNull();
});

it("sürükleme başlayınca ve bitince bildirir (sayfa kaydırması kapatılsın)", async () => {
  const { onGesture, onSelect } = await setup(null);
  const touch = { nativeEvent: { touches: [{ pageX: 10, pageY: 10 }], pageX: 10, pageY: 10 } };
  const body = screen.getByTestId("meme-layer-L1");
  await fireEvent(body, "responderGrant", touch);
  expect(onSelect).toHaveBeenCalledWith("L1");
  expect(onGesture).toHaveBeenLastCalledWith(true);
  await fireEvent(body, "responderRelease", touch);
  expect(onGesture).toHaveBeenLastCalledWith(false);
  await fireEvent(body, "responderGrant", touch);
  await fireEvent(body, "responderTerminate", touch);
  expect(onGesture).toHaveBeenLastCalledWith(false);
});

const at = (x: number, y: number, fingers = 1) => ({
  nativeEvent: { touches: Array.from({ length: fingers }, () => ({ pageX: x, pageY: y })), pageX: x, pageY: y },
});

it("yazıya sürüklemeden dokununca yerinde düzenleme açılır", async () => {
  const text = { ...layer, id: "T1", kind: "text", text: "Merhaba" } as MemeLayer;
  const { onEdit } = await setup(null, [text]);
  const body = screen.getByTestId("meme-layer-T1");
  await fireEvent(body, "responderGrant", at(10, 10));
  await fireEvent(body, "responderMove", at(12, 11));
  await fireEvent(body, "responderRelease", at(12, 11));
  expect(onEdit).toHaveBeenCalledWith("T1");
});

it("yazı sürüklenince ya da iki parmakla tutulunca düzenleme açılmaz", async () => {
  const text = { ...layer, id: "T1", kind: "text", text: "Merhaba" } as MemeLayer;
  const { onEdit } = await setup(null, [text]);
  const body = screen.getByTestId("meme-layer-T1");
  await fireEvent(body, "responderGrant", at(10, 10));
  await fireEvent(body, "responderMove", at(60, 40));
  await fireEvent(body, "responderRelease", at(60, 40));
  await fireEvent(body, "responderGrant", at(10, 10));
  await fireEvent(body, "responderMove", at(10, 10, 2));
  await fireEvent(body, "responderRelease", at(10, 10));
  expect(onEdit).not.toHaveBeenCalled();
});

it("çıkartmaya dokununca düzenleme açılmaz (yazısı yok)", async () => {
  const { onEdit } = await setup(null);
  const body = screen.getByTestId("meme-layer-L1");
  await fireEvent(body, "responderGrant", at(10, 10));
  await fireEvent(body, "responderRelease", at(10, 10));
  expect(onEdit).not.toHaveBeenCalled();
});

const two = (a: [number, number], b: [number, number]) => ({
  nativeEvent: {
    touches: [
      { pageX: a[0], pageY: a[1] },
      { pageX: b[0], pageY: b[1] },
    ],
    pageX: a[0],
    pageY: a[1],
  },
});

it("pinchLayer: parmak arası iki katına çıkınca boyut iki katı, 90° dönünce açı +90", () => {
  const out = pinchLayer({ ...layer, size: 0.1, rotation: 10 }, 50, 0, 100, Math.PI / 2);
  expect(out.size).toBeCloseTo(0.2);
  expect(out.rotation).toBeCloseTo(100);
});

it("tuvalin boş yerinde iki parmakla seçili katman büyür (katmanın üstünde olmasa da)", async () => {
  const { onChange, onSelect } = await setup("L1");
  const bg = screen.getByTestId("meme-canvas-bg");
  await fireEvent(bg, "responderGrant", two([100, 100], [150, 100]));
  await fireEvent(bg, "responderMove", two([100, 100], [150, 100]));
  await fireEvent(bg, "responderMove", two([100, 100], [200, 100]));
  await fireEvent(bg, "responderRelease", two([100, 100], [200, 100]));
  expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ id: "L1", size: layer.size * 2 }));
  // Büyütme hareketi seçimi kaldırmaz.
  expect(onSelect).not.toHaveBeenCalledWith(null);
});

it("tuvalin boş yerine dokununca seçim kalkar", async () => {
  const { onSelect, onChange } = await setup("L1");
  const bg = screen.getByTestId("meme-canvas-bg");
  await fireEvent(bg, "responderGrant", at(10, 10));
  await fireEvent(bg, "responderRelease", at(10, 10));
  expect(onSelect).toHaveBeenCalledWith(null);
  expect(onChange).not.toHaveBeenCalled();
});

it("köşe tutamacı tek parmakla büyütür ve döndürür", async () => {
  const { onChange } = await setup("L1");
  // Katman 100×100: köşe merkezden (50, 50) uzakta. Merkez (200, 200) olsun → köşe (250, 250).
  await fireEvent(screen.getByTestId("meme-layer-L1"), "layout", {
    nativeEvent: { layout: { width: 100, height: 100 } },
  });
  const h = screen.getByTestId("layer-handle");
  await fireEvent(h, "responderGrant", at(250, 250));
  // Merkezden iki kat uzağa: boyut iki katı, açı aynı.
  await fireEvent(h, "responderMove", at(300, 300));
  expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ size: layer.size * 2 }));
  expect(onChange.mock.lastCall[0].rotation).toBeCloseTo(layer.rotation);
  // Merkez etrafında 90° döndür (aynı uzaklık).
  await fireEvent(h, "responderMove", at(150, 250));
  expect(onChange.mock.lastCall[0].rotation).toBeCloseTo(layer.rotation + 90);
  await fireEvent(h, "responderRelease", at(150, 250));
});

it("seçili olmayan katmanda tutamaç yok", async () => {
  await setup(null);
  expect(screen.queryByTestId("layer-handle")).toBeNull();
});
