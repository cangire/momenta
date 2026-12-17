import { act, render } from "@testing-library/react-native";

import { isStaleVideo, syncScript, YouTubePlayer } from "@/components/youtube-player";

// WebView yerine: gönderilen komutları ve sayfadan gelen mesaj işleyicisini yakalar.
const injected: string[] = [];
let onMessage: ((e: { nativeEvent: { data: string } }) => void) | undefined;
jest.mock("react-native-webview", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { forwardRef, useImperativeHandle } = require("react");
  const FakeWebView = forwardRef((props: { onMessage: typeof onMessage }, ref: unknown) => {
    onMessage = props.onMessage;
    useImperativeHandle(ref, () => ({ injectJavaScript: (s: string) => injected.push(s) }));
    return null;
  });
  FakeWebView.displayName = "FakeWebView";
  return { WebView: FakeWebView };
});

const send = (data: string) => act(() => onMessage?.({ nativeEvent: { data } }));
const syncs = () => injected.filter((s) => s.includes("sync("));

beforeEach(() => {
  injected.length = 0;
});

it("isStaleVideo / syncScript", () => {
  expect(isStaleVideo("A", "B")).toBe(true);
  expect(isStaleVideo("B", "B")).toBe(false);
  expect(isStaleVideo(undefined, "B")).toBe(false);
  expect(isStaleVideo("", "B")).toBe(false);
  expect(syncScript("abc_D-1", true)).toBe("try{sync('abc_D-1',true);}catch(e){}true;");
  // Video kimliğinde yalnızca harf / rakam / _ / - (sayfaya kod girmesin).
  expect(syncScript("x');alert(1)//", false)).toBe("try{sync('xalert1',false);}catch(e){}true;");
});

it("oynatıcı hazır olmadan video değiştiyse, hazır olunca yeni videoya eşitlenir", async () => {
  const view = await render(<YouTubePlayer muted videoId="AAA" />);
  // Kaydırıldı: oynatıcı daha hazır değilken yeni video istendi (bu komut sayfada kaybolabilir).
  await view.rerender(<YouTubePlayer muted videoId="BBB" />);
  injected.length = 0;
  await send("ready");
  expect(syncs()).toEqual([syncScript("BBB", false)]);
});

it("ekrandaki oynatıcı eski videoyu oynatıyorsa istenen video açılır; doğru videoda komut gitmez", async () => {
  const view = await render(<YouTubePlayer muted videoId="AAA" />);
  await send("ready");
  await view.rerender(<YouTubePlayer muted videoId="BBB" />);
  injected.length = 0;
  await send("state:1:AAA");
  expect(syncs()).toEqual([syncScript("BBB", false)]);
  injected.length = 0;
  await send("state:1:BBB");
  await send("state:-1:AAA"); // başlamadı: henüz karar verilmez
  await send("state:1"); // eski biçim (kimliksiz)
  expect(syncs()).toEqual([]);
});

it("beklemeye geçen oynatıcıya yeni video yalnızca hazırlanır (görünmeden oynatılmaz)", async () => {
  const view = await render(<YouTubePlayer muted videoId="AAA" />);
  await send("ready");
  injected.length = 0;
  await view.rerender(<YouTubePlayer muted videoId="CCC" standby />);
  expect(injected.some((s) => s.includes(syncScript("CCC", true)))).toBe(true);
  expect(injected.some((s) => s.includes(syncScript("CCC", false)))).toBe(false);
});

it("beklemedeki oynatıcıda eşitleme yapılmaz (görünmeyen oynatıcı oynatılmaz)", async () => {
  await render(<YouTubePlayer muted videoId="AAA" standby />);
  injected.length = 0;
  await send("state:1:ZZZ");
  expect(syncs()).toEqual([]);
});

it("kaydırınca (video ve bekleme aynı anda değişir) önce video değişir, sonra oynatılır", async () => {
  const view = await render(<YouTubePlayer muted videoId="AAA" standby />);
  await send("ready");
  injected.length = 0;
  await view.rerender(<YouTubePlayer muted videoId="BBB" standby={false} />);
  const vidAt = injected.findIndex((s) => s.includes(syncScript("BBB", false)));
  const playAt = injected.findIndex((s) => s.includes("window.__standby=false"));
  expect(vidAt).toBeGreaterThanOrEqual(0);
  expect(playAt).toBeGreaterThan(vidAt);
  // Etkin olunca yüklü video istenenden farklıysa onu yükler (eskiyi baştan oynatmaz).
  expect(injected[playAt]).toContain("curVid()!==window.__vid");
});

it("yüklenirken (3) de eski video yakalanır", async () => {
  const view = await render(<YouTubePlayer muted videoId="AAA" />);
  await send("ready");
  await view.rerender(<YouTubePlayer muted videoId="BBB" />);
  injected.length = 0;
  await send("state:3:AAA");
  expect(syncs()).toEqual([syncScript("BBB", false)]);
});

describe("sesli başlatma", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());
  const muteCmd = () => injected.filter((s) => s === "window.__muted=true;true;");

  it("video yükleniyorsa (3) sessize geçmez; oynamaya başlayınca bırakır", async () => {
    const onAutoMuted = jest.fn();
    await render(<YouTubePlayer muted={false} videoId="AAA" onAutoMuted={onAutoMuted} />);
    await send("ready");
    await send("state:3:AAA");
    await act(() => jest.advanceTimersByTime(6000));
    expect(onAutoMuted).not.toHaveBeenCalled();
    expect(muteCmd()).toEqual([]);
    await send("state:1:AAA");
    await act(() => jest.advanceTimersByTime(6000));
    expect(onAutoMuted).not.toHaveBeenCalled();
  });

  it("oynatma hiç başlamıyorsa (ses reddedildi) birkaç denemeden sonra sessize geçer", async () => {
    const onAutoMuted = jest.fn();
    await render(<YouTubePlayer muted={false} videoId="AAA" onAutoMuted={onAutoMuted} />);
    await send("ready");
    await send("state:-1:AAA");
    await act(() => jest.advanceTimersByTime(3000));
    expect(onAutoMuted).toHaveBeenCalledTimes(1);
    expect(muteCmd().length).toBe(1);
  });
});
