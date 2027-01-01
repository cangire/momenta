/* eslint-disable @typescript-eslint/no-require-imports */
import { render, screen as s, fireEvent as fire } from "@testing-library/react-native";
import { t } from "@/lib/i18n";
import { createSupabaseMock } from "@/test-utils/supabase-mock";
const mockDb = createSupabaseMock();
jest.mock("@/lib/supabase", () => ({
  get supabase() {
    return mockDb.supabase;
  },
}));
jest.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ session: { user: { id: "me" } } }) }));
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn() }),
  Stack: { Screen: () => null },
  useFocusEffect: (fn: () => void) => require("react").useEffect(fn, [fn]),
  Link: ({ children }: { children: unknown }) => children,
  router: { push: jest.fn(), replace: jest.fn(), canGoBack: () => false },
}));
jest.mock("@expo/vector-icons/Ionicons", () => "Icon");
jest.mock("react-native-safe-area-context", () => ({
  SafeAreaView: require("react-native").View,
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock("react-native-webview", () => ({ WebView: "WebView" }));
jest.mock("react-native-reanimated", () => ({ default: require("react-native").Animated, __esModule: true }));
jest.mock("react-native-worklets", () => ({}));
const press = async (text: string) => fire.press(await s.findByText(text));
const tap = async (label: string) => fire.press(s.getByLabelText(label));
const fn = jest.fn();
beforeEach(() => {
  fn.mockReset();
});
const mockAudio = { replace: jest.fn(), play: jest.fn(), pause: jest.fn() };
jest.mock("expo-audio", () => ({
  useAudioRecorder: () => ({}),
  useAudioRecorderState: () => ({}),
  useAudioPlayer: () => mockAudio,
  useAudioPlayerStatus: () => ({ playing: false }),
  setAudioModeAsync: async () => {},
  RecordingPresets: { HIGH_QUALITY: {} },
  IOSOutputFormat: { LINEARPCM: "lpcm" },
}));
jest.mock("expo-video", () => ({ VideoView: "VideoView", useVideoPlayer: () => ({}) }));
jest.mock("expo-web-browser", () => ({ openBrowserAsync: jest.fn() }));
jest.mock("@/lib/oauth", () => ({ signInWithProvider: jest.fn() }));
jest.mock("@/lib/steam", () => ({ getSteamLink: async () => null }));
jest.mock("@/lib/xbox", () => ({ getXboxLink: async () => null }));
jest.mock("@/lib/community", () => ({ getCreations: async () => [], getPinnedCreation: async () => null }));
jest.mock("@/lib/memes", () => ({ ...jest.requireActual("@/lib/memes"), getMemes: async () => [] }));
jest.mock("@/components/entry-menu", () => ({ useEntryMenu: () => ({}) }));
jest.mock("@/lib/content-types", () => ({ useHiddenTypes: () => new Set(["game"]) }));
jest.mock("@/lib/not-suggested", () => ({ useNotSuggested: () => new Set(["u"]) }));
jest.mock("@/lib/suggestions", () => ({
  getSuggestions: async () => [
    { type: "game", id: "g", title: "Oyun" },
    { type: "movie", id: "u", title: "Gizli" },
  ],
}));
jest.mock("@/lib/groups", () => ({ getMyGroups: async () => [] }));
jest.mock("@/lib/social", () => ({
  listMutuals: async () => [],
  existingRecommendations: async () => [],
  getIncoming: async () => [],
}));
jest.mock("@/lib/lists", () => ({ getListSharedWith: async () => [] }));
jest.mock("@/lib/reviews", () => ({
  ...jest.requireActual("@/lib/reviews"),
  listReplies: async () => [],
  setReviewLike: jest.fn(async () => {}),
}));
jest.mock("@livekit/react-native", () => ({
  AndroidAudioTypePresets: { communication: {} },
  AudioSession: {
    configureAudio: async () => {},
    setAppleAudioConfiguration: async () => {},
    startAudioSession: jest.fn(async () => {}),
    stopAudioSession: jest.fn(async () => {}),
  },
  LiveKitRoom: () => null,
}));
const mockRoom = {
  on: jest.fn().mockReturnThis(),
  connect: jest.fn(async () => {
    throw Error("offline");
  }),
  disconnect: jest.fn(async () => {}),
  removeAllListeners: jest.fn(),
};
jest.mock("livekit-client", () => ({ Room: jest.fn(() => mockRoom), RoomEvent: {} }));
it("components/music-tracks · önizleme doğru kaynaktan oynatılır", async () => {
  const M = require("@/components/music-tracks");
  await render(<M.MusicTracks detail={{ musicKind: "track", previewUrl: "local.mp3" }} />);
  await press(t("musicTracks.listenPreview"));
  expect(mockAudio.replace).toHaveBeenCalledWith({ uri: "local.mp3" });
  expect(mockAudio.play).toHaveBeenCalledTimes(1);
});
it("components/new-chat-sheet · alıcı seçimini iptal etme", async () => {
  const M = require("@/components/new-chat-sheet");
  await render(<M.NewChatSheet onClose={fn} />);
  await tap(t("common.close"));
  expect(fn).toHaveBeenCalledTimes(1);
});
it("components/own-video-dub · video seçilmeden dublaj başlamaz", async () => {
  const M = require("@/components/own-video-dub");
  await render(<M.OwnVideoDubEditor value={null} onChange={fn} />);
  expect(s.getByText(t("ownVideo.pickFromGallery"))).toBeTruthy();
  expect(s.queryByText(t("ownVideo.dub"))).toBeNull();
});
it("components/pick-card · öneri kartı ile normal kayıt ayrılır", async () => {
  const M = require("@/components/pick-card");
  expect([null, {}, { pick: { id: "1" } }, 42].map(M.isPickItem)).toEqual([false, false, true, false]);
});
it("components/podcast-episodes · bölüm gelmediyse oynatıcı görünmez", async () => {
  const M = require("@/components/podcast-episodes");
  await render(<M.PodcastEpisodes detail={{ podcastEpisodes: [] }} />);
  expect(s.toJSON()).toBeNull();
});
it("components/promo-card · indirim kartı doğru içeriğe gider", async () => {
  const M = require("@/components/promo-card");
  await render(
    <M.PromoCard
      promo={{
        kind: "deal",
        mediaId: "a",
        title: "Ralli",
        initialCents: 300,
        finalCents: 150,
        currency: "TRY",
        discountPercent: 50,
      }}
    />,
  );
  await press("Ralli");
  expect(require("expo-router").router.push).toHaveBeenCalledWith({ pathname: "/media/[id]", params: { id: "a" } });
});
it("components/recommend-button · arkadaş yoksa gönderim yerine açıklama sunulur", async () => {
  const M = require("@/components/recommend-button");
  await render(<M.RecommendButton title="Kitap" mediaId="a" />);
  await press(t("recommendButton.label"));
  expect(await s.findByText(t("recommendButton.empty"))).toBeTruthy();
});
it("components/recommendation-card · öneriye yanıt verme", async () => {
  const M = require("@/components/recommendation-card");
  await render(
    <M.RecommendationCard
      thread={{ direction: "received", createdAt: "2026-01-01", media: { id: "1", type: "movie", title: "A" } }}
      onReply={fn}
    />,
  );
  await press(t("recommendationChat.reply"));
  expect(fn).toHaveBeenCalledTimes(1);
});
it("components/reels/share-sheet · grup bulunmayınca toplu gönderim gösterilmez", async () => {
  const M = require("@/components/reels/share-sheet");
  await render(<M.ShareSheet reel={{ type: "movie", mediaId: "a", title: "Film" }} onClose={fn} />);
  expect(await s.findByText(t("reels.noGroups"))).toBeTruthy();
});
it("components/review-thread · beğeni oturum sahibi ve yorum kimliği ile kaydolur", async () => {
  const M = require("@/components/review-thread");
  await render(
    <M.ReviewThread
      review={{ id: "r", author: { id: "a" }, likes: 0, likedByMe: false, replies: 0 }}
      blocked={new Set()}
    />,
  );
  await tap(t("common.a11y.like"));
  expect(require("@/lib/reviews").setReviewLike).toHaveBeenCalledWith("me", "r", true);
});
it("components/share-list-sheet · özel liste gizlilik açıklamasını gösterir", async () => {
  const M = require("@/components/share-list-sheet");
  await render(<M.ShareListSheet myId="me" listId="l" isPublic={false} onClose={fn} />);
  expect(s.getByText(t("shareList.notePrivate"))).toBeTruthy();
  await tap(t("common.close"));
  expect(fn).toHaveBeenCalledTimes(1);
});
it("components/social-sign-in · onaysız Google girişi başlatılmaz", async () => {
  const M = require("@/components/social-sign-in");
  await render(<M.SocialSignIn accepted={false} />);
  await tap(t("signIn.continueGoogle"));
  expect(s.getByText(t("signIn.mustAccept"))).toBeTruthy();
  expect(require("@/lib/oauth").signInWithProvider).not.toHaveBeenCalled();
});
it("components/steam-card · bağlı olmayan Steam hesabı bağlantı seçeneği sunar", async () => {
  const M = require("@/components/steam-card");
  await render(<M.SteamCard onSynced={fn} />);
  expect(await s.findByText(t("steamCard.connect"))).toBeTruthy();
});
it("components/store-prices · mağazanın bölgesel kopyaları tek seçeneğe iner", async () => {
  const M = require("@/components/store-prices");
  const prices = ["UK", "FR"].map((region, i) => ({
    shop: "Store " + region,
    priceCents: 100 + i,
    currency: "TRY",
    cut: 0,
    url: region,
  }));
  await render(<M.StorePrices prices={prices} />);
  await press("Store");
  expect(require("expo-web-browser").openBrowserAsync).toHaveBeenCalledWith("UK");
});
it("components/suggestions-list · gizli tür ve istenmeyen içerik önerilerde elenir", async () => {
  const M = require("@/components/suggestions-list");
  await render(<M.SuggestionsList />);
  expect(await s.findByText(t("suggestions.empty"))).toBeTruthy();
  expect(s.queryByText("Gizli")).toBeNull();
  expect(s.queryByText("Oyun")).toBeNull();
});
it("components/taste-result · sonuç ekranını öneri eklemeden bitirme", async () => {
  const M = require("@/components/taste-result");
  await render(<M.TasteResult picks={[]} onDone={fn} />);
  await press(t("taste.resultDone"));
  expect(fn).toHaveBeenCalledTimes(1);
});
it("components/timed-overlay-editor · kısa videoda yazı süresi videoyu aşmaz", async () => {
  const M = require("@/components/timed-overlay-editor");
  await render(<M.TimedOverlayEditor value={[]} duration={2} onChange={fn} />);
  await press(t("timedOverlay.addText"));
  expect(fn).toHaveBeenCalledWith([expect.objectContaining({ start: 0, end: 2, kind: "text" })]);
});
it("components/user-creations · boş üretici rafı görünmez", async () => {
  const M = require("@/components/user-creations");
  await render(<M.UserCreations userId="x" title="Eser" />);
  expect(s.toJSON()).toBeNull();
});
it("components/user-library-shelves · sekiz puan favorilere girer ve yedi dışarıda kalır", async () => {
  const M = require("@/components/user-library-shelves");
  const items = [{ rating: 7 }, { rating: 8 }, { rating: null }];
  expect(M.sectionItems(items, "favorites")).toEqual([items[1]]);
});
it("components/voice-recorder · kaydı silmek taslaktan sesi kaldırır", async () => {
  const M = require("@/components/voice-recorder");
  await render(<M.VoiceRecorder value={{ uri: "local", ms: 1500, rate: 1 }} onChange={fn} />);
  await tap(t("voiceRecorder.deleteVoice"));
  expect(fn).toHaveBeenCalledWith(null);
});
it("components/voice-room-view · yerel ses oturumu odadan çıkınca kapanır", async () => {
  const M = require("@/components/voice-room-view");
  const audio = require("@livekit/react-native").AudioSession;
  const view = await render(<M.default url="local" token="test" onLeave={fn} />);
  expect(audio.startAudioSession).toHaveBeenCalledTimes(1);
  await view.unmount();
  expect(audio.stopAudioSession).toHaveBeenCalledTimes(1);
});
it("components/voice-room-view.web · bağlantı hatasını gösterip web dinleyicilerini temizler", async () => {
  const M = require("@/components/voice-room-view.web");
  const view = await render(<M.default url="local" token="test" onLeave={fn} />);
  expect(await s.findByText("offline")).toBeTruthy();
  await view.unmount();
  expect(mockRoom.removeAllListeners).toHaveBeenCalledTimes(1);
  expect(mockRoom.disconnect).toHaveBeenCalledTimes(1);
});
it("components/xbox-card · Xbox bağlantısı anahtar açıklamasını açar", async () => {
  const M = require("@/components/xbox-card");
  await render(<M.XboxCard onSynced={fn} />);
  await press(t("xboxCard.connect"));
  expect(s.getByText(t("xboxCard.keyNote"))).toBeTruthy();
});
it("components/youtube-section · video adresini dış tarayıcıya iletir", async () => {
  const M = require("@/components/youtube-section");
  await render(
    <M.YoutubeSection detail={{ youtube: { videos: [], playlists: [], url: "https://example.test/video" } }} />,
  );
  await press(t("youtube.open"));
  expect(require("expo-web-browser").openBrowserAsync).toHaveBeenCalledWith("https://example.test/video");
});
