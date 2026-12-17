import { fireEvent, render, screen } from "@testing-library/react-native";

import { MemeCanvas, type MemeLayer } from "@/components/meme-canvas";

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

async function setup(selected: string | null) {
  const onDelete = jest.fn();
  const onGesture = jest.fn();
  const onSelect = jest.fn();
  await render(
    <MemeCanvas
      aspect={1}
      layers={[layer]}
      selected={selected}
      onSelect={onSelect}
      onChange={() => {}}
      onDelete={onDelete}
      onGesture={onGesture}
    />,
  );
  // Tuvalin boyutu ölçülünce katmanlar çizilir.
  await fireEvent(screen.getByTestId("meme-canvas"), "layout", {
    nativeEvent: { layout: { width: 300, height: 300 } },
  });
  return { onDelete, onGesture, onSelect };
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
