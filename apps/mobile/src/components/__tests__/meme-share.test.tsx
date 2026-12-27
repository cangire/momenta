import { act, renderHook } from "@testing-library/react-native";

import type { Mode, Picked } from "@/components/meme-editor/constants";
import { useDraft, type Draft } from "@/components/meme-editor/use-draft";
import { useLayers } from "@/components/meme-editor/use-layers";
import { useLook } from "@/components/meme-editor/use-look";
import { useShare } from "@/components/meme-editor/use-share";
import { t } from "@/lib/i18n";
import { createMeme } from "@/lib/memes";
import { captureView } from "@/lib/snapshot";

jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("@/components/meme-canvas", () => ({}));
jest.mock("@/lib/haptics", () => ({ success: jest.fn() }));
jest.mock("@/lib/klipy", () => ({ klipyCustomerId: (x: string) => x, klipyShared: jest.fn() }));
jest.mock("@/lib/meme-audio", () => ({
  primeMemeAudio: jest.fn(),
  primeMemeCaption: jest.fn(),
  primeMemeFx: jest.fn(),
  uploadMemeAudio: jest.fn(() => Promise.resolve("ses")),
}));
jest.mock("@/lib/memes", () => ({
  createMeme: jest.fn(() => Promise.resolve("yeni")),
  uploadMemeImage: jest.fn(() => Promise.resolve("resim")),
}));
jest.mock("@/lib/snapshot", () => ({ captureView: jest.fn(() => Promise.resolve("çekim")) }));
jest.mock("@/lib/video", () => ({
  uploadMemeVideo: () => Promise.resolve("video"),
  videoStills: () => Promise.resolve({ frames: ["1", "2", "3"] }),
}));

const scene: Picked = { url: "https://a/1", aspect: 1.5 };
const dub = { youtubeId: "v", start: 1.4, end: 5, take: null };
const own = { uri: "o", durationMs: 9000, width: 9, height: 16, source: "k", take: { uri: "t", rate: 1, ms: 3 } };

async function setup({ mode = "image", picked = scene }: { mode?: Mode; picked?: Picked } = {}, draft = {}) {
  const onError = jest.fn();
  const onDone = jest.fn();
  const canvasRef = { current: {} as never };
  const hook = await renderHook(() => {
    const canvas = useLayers();
    const look = useLook(picked);
    const base = useDraft(null).draft;
    const share = useShare({
      userId: "me",
      mode,
      picked,
      dub: dub as never,
      draft: { ...base, ...draft } as Draft,
      canvas,
      look,
      canvasRef,
      mediaId: "m",
      hasSpoiler: false,
      pro: true,
      onError,
      onDone,
    });
    return { canvas, share };
  });
  const share = () => act(() => hook.result.current.share.share());
  return { hook, share, onError, onDone };
}
const sent = () => jest.mocked(createMeme).mock.calls[0][0];

beforeEach(() => jest.clearAllMocks());

it("boş tuval paylaşılmaz; animasyonlu katman resme basılmaz, ayrıca gider", async () => {
  const { hook, share, onError, onDone } = await setup();
  await share();
  expect(onError).toHaveBeenLastCalledWith(t("memeNew.needContent"));
  await act(async () => void hook.result.current.canvas.add({ kind: "bubble", text: "NE", size: 0.1, anim: "pulse" }));
  await share();
  expect(sent()).toMatchObject({ scene: scene.url, imageUrl: "resim", aspect: 1.5, mediaId: "m" });
  expect(sent().overlays).toHaveLength(1);
  expect(onDone).toHaveBeenCalledWith("yeni");
});

it("KLIPY GIF'i yüklenmeden, kendi adresiyle gider; yazı yoksa stil de yok", async () => {
  const picked = { url: "https://k/1.gif", aspect: 2, klipy: { slug: "g", q: "kedi" } };
  const { share } = await setup({ picked });
  await share();
  expect(sent()).toMatchObject({ scene: "klipy:g", imageUrl: picked.url, captionStyle: null });
  expect(captureView).not.toHaveBeenCalled();
});

it("kesit ve kendi video: kapak seçilen kareden", async () => {
  await (await setup({ mode: "dub" }, { cover: 2, caption: "yorum" })).share();
  expect(sent()).toMatchObject({ scene: "yt:v:1", imageUrl: "https://i.ytimg.com/vi/v/hq2.jpg", topText: "yorum" });
  jest.mocked(createMeme).mockClear();
  await (await setup({ mode: "own" }, { own })).share();
  expect(sent()).toMatchObject({ scene: "own:me:k", aspect: 9 / 16, video: { url: "video" } });
});

it("sunucunun sınır iletisi olduğu gibi, diğer hatalar genel gösterilir; yeniden denenebilir", async () => {
  const { hook, share, onError, onDone } = await setup({ mode: "dub" });
  jest.mocked(createMeme).mockRejectedValueOnce(new Error("Günlük sınır doldu"));
  await share();
  expect(onError).toHaveBeenLastCalledWith("Günlük sınır doldu");
  jest.mocked(createMeme).mockRejectedValueOnce(new Error("ağ"));
  await share();
  expect(onError).toHaveBeenLastCalledWith(expect.stringContaining(t("memeNew.shareFailed")));
  expect(hook.result.current.share.saving).toBe(false);
  expect(onDone).not.toHaveBeenCalled();
});

it("katmanlar: silinen seçili kalmaz, öne al sıranın sonuna taşır", async () => {
  const { result } = await renderHook(() => useLayers());
  await act(async () => result.current.addClassic());
  const [top, bottom] = result.current.layers;
  expect(result.current.current).toEqual(top);
  await act(async () => result.current.bringFront());
  expect(result.current.layers).toEqual([bottom, top]);
  await act(async () => result.current.remove(top.id));
  expect(result.current.selected).toBeNull();
});
