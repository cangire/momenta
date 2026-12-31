import { act, renderHook } from "@testing-library/react-native";

import { useLayers } from "@/components/meme-editor/use-layers";
import { useLook } from "@/components/meme-editor/use-look";
import { useMemeAi } from "@/components/meme-editor/use-meme-ai";
import { t } from "@/lib/i18n";
import { askMemeAi } from "@/lib/meme-ai";

jest.mock("@/components/meme-canvas", () => ({}));
jest.mock("@/lib/meme-ai", () => ({
  askMemeAi: jest.fn(() => Promise.resolve({ ops: [], reply: "tamam" })),
  applyMemeAiOps: (_: unknown, s: { layers: unknown[] }) => ({
    layers: s.layers,
    region: { x: 0, y: 0, w: 0.5, h: 0.5 },
    selected: null,
  }),
}));
jest.mock("@/lib/snapshot", () => ({ snapshotAvailable: false }));

const picked = { url: "https://a/1", aspect: 1.5 };
const setup = async (onError = jest.fn()) => {
  const { result } = await renderHook(() => {
    const canvas = useLayers();
    const look = useLook(picked);
    return { look, ai: useMemeAi({ picked, canvas, look, canvasRef: { current: null }, onError }) };
  });
  const run = async (text: string) => {
    await act(async () => result.current.ai.setText(text));
    await act(() => result.current.ai.run());
  };
  return { result, run, onError };
};

beforeEach(() => jest.clearAllMocks());

it("yapay zekâ kırpınca seçili oran bırakılır; geri alınca görselin kendi oranına dönülür", async () => {
  const { result, run } = await setup();
  await act(async () => result.current.look.setCrop(1));
  await run("yüze yaklaş");
  expect(result.current.look.region).toEqual({ x: 0, y: 0, w: 0.5, h: 0.5 });
  expect(result.current.look.crop).toBeNull();
  expect(result.current.ai.reply).toBe("tamam");
  await act(async () => result.current.ai.undo());
  expect(result.current.look.region).toBeNull();
  expect(result.current.look.aspect).toBe(1.5);
});

it("kısa komut gönderilmez; hata olursa söylenir ve yeniden denenebilir", async () => {
  const { result, run, onError } = await setup();
  await run("a");
  expect(askMemeAi).not.toHaveBeenCalled();
  jest.mocked(askMemeAi).mockRejectedValueOnce(new Error(""));
  await run("komik yap");
  expect(onError).toHaveBeenLastCalledWith(t("memeFx.aiFailed"));
  expect(result.current.ai.busy).toBe(false);
});
