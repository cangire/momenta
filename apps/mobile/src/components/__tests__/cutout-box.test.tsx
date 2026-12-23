import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react-native";
import { Alert } from "react-native";

import type { MemeLayer } from "@/components/meme-canvas";
import { CutoutBox, useCutouts } from "@/components/meme-editor/cutout-box";
import { LayerPanel } from "@/components/meme-editor/layer-panel";
import { cutOut, deleteCutout, listCutouts, type Cutout } from "@/lib/cutout";
import { t } from "@/lib/i18n";

jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
jest.mock("@/components/meme-canvas", () => ({ TEXT_COLORS: [] }));
jest.mock("@/lib/cutout", () => ({
  cutOut: jest.fn(),
  deleteCutout: jest.fn(() => Promise.resolve()),
  listCutouts: jest.fn(() => Promise.resolve([])),
}));

const sticker: Cutout = { id: "1-1000", plain: "p.png", outlined: "o.png", aspect: 1 };
const photo: MemeLayer = { id: "L", kind: "image", uri: "foto.jpg", x: 0.5, y: 0.5, size: 0.3, rotation: 0 };

beforeEach(() => jest.clearAllMocks());

it("kesilen çıkartma dokununca eklenir, basılı tutunca silme sorulur", async () => {
  const onAdd = jest.fn();
  const onRemove = jest.fn();
  await render(
    <CutoutBox saved={[sticker]} busy={false} locked={false} onPick={jest.fn()} onAdd={onAdd} onRemove={onRemove} />,
  );
  await fireEvent.press(screen.getByTestId("cutout-1-1000"));
  expect(onAdd).toHaveBeenCalledWith(sticker);
  await fireEvent(screen.getByTestId("cutout-1-1000"), "longPress");
  expect(onRemove).toHaveBeenCalledWith(sticker);
});

it("Üretici olmayana kilitli görünür, kayıtlılar gizlenir", async () => {
  await render(
    <CutoutBox saved={[sticker]} busy={false} locked onPick={jest.fn()} onAdd={jest.fn()} onRemove={jest.fn()} />,
  );
  expect(screen.getByText(t("editor.pro"))).toBeTruthy();
  expect(screen.queryByTestId("cutout-1-1000")).toBeNull();
});

it("kesme hatası söylenir, silme onayla olur", async () => {
  jest.mocked(listCutouts).mockResolvedValue([sticker]);
  const onError = jest.fn();
  const { result } = await renderHook(() => useCutouts("me", onError));
  await waitFor(() => expect(result.current.saved).toEqual([sticker]));

  jest.mocked(cutOut).mockRejectedValue(new Error("bulunamadı"));
  await act(async () => expect(await result.current.cut("foto.jpg")).toBeNull());
  expect(onError).toHaveBeenLastCalledWith("bulunamadı");

  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  await act(async () => result.current.remove(sticker));
  expect(deleteCutout).not.toHaveBeenCalled();
  await act(async () => alert.mock.calls[0][2]![1].onPress!());
  expect(deleteCutout).toHaveBeenCalledWith("me", "1-1000");
  expect(result.current.saved).toEqual([]);
});

describe("fotoğraf katmanı", () => {
  const panel = (current: MemeLayer, p: { onCut?: () => void } = {}) => {
    const update = jest.fn();
    return {
      update,
      ui: <LayerPanel current={current} pro update={update} bringFront={jest.fn()} removeCurrent={jest.fn()} {...p} />,
    };
  };

  it("arka planı silinebilir; cihaz desteklemiyorsa düğme yok", async () => {
    const onCut = jest.fn();
    const view = await render(panel(photo, { onCut }).ui);
    await fireEvent.press(screen.getByText(new RegExp(t("cutout.remove"))));
    expect(onCut).toHaveBeenCalled();
    await view.rerender(panel(photo).ui);
    expect(screen.queryByText(new RegExp(t("cutout.remove")))).toBeNull();
  });

  it("kesilmişte beyaz kenar açılıp kapanır", async () => {
    const { update, ui } = panel({ ...photo, uri: "o.png", cutout: { plain: "p.png", outlined: "o.png" } });
    await render(ui);
    await fireEvent.press(screen.getByText(t("cutout.edge")));
    expect(update).toHaveBeenCalledWith({ uri: "p.png" });
  });
});
