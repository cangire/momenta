import { fireEvent, render, screen } from "@testing-library/react-native";

import type { MemeLayer } from "@/components/meme-canvas";
import { LayerPanel } from "@/components/meme-editor/layer-panel";

jest.mock("@/components/fx-layer", () => ({
  FxAnim: ({ children }: { children: unknown }) => children,
  FxBubble: () => null,
}));
jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));

const layer: MemeLayer = { id: "T1", kind: "text", text: "Merhaba", x: 0.5, y: 0.5, size: 0.09, rotation: 0 };

async function setup(pro: boolean) {
  const update = jest.fn();
  await render(<LayerPanel current={layer} pro={pro} update={update} bringFront={() => {}} removeCurrent={() => {}} />);
  return update;
}

it("animasyonlu katman Üretici'de: üye olmayan seçemez", async () => {
  const update = await setup(false);
  await fireEvent.press(screen.getByTestId("anim-shake"));
  expect(update).not.toHaveBeenCalled();
});

it("üretici animasyon seçer", async () => {
  const update = await setup(true);
  await fireEvent.press(screen.getByTestId("anim-shake"));
  expect(update).toHaveBeenCalledWith({ anim: "shake" });
});
