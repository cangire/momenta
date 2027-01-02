/* eslint-disable @typescript-eslint/no-require-imports */
import { render, screen as s, fireEvent as fire, act, renderHook } from "@testing-library/react-native";
import { Alert } from "react-native";
import { t } from "@/lib/i18n";
import { createSupabaseMock } from "@/test-utils/supabase-mock";
const mockDb = createSupabaseMock();
jest.mock("@/lib/supabase", () => ({
  get supabase() {
    return mockDb.supabase;
  },
}));
jest.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ session: null }) }));
jest.mock("expo-router", () => ({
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
jest.mock("expo-audio", () => ({
  useAudioRecorder: () => ({}),
  useAudioPlayer: () => ({ pause: jest.fn() }),
  RecordingPresets: { HIGH_QUALITY: {} },
  IOSOutputFormat: { LINEARPCM: "lpcm" },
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
jest.mock("@/lib/accounts", () => ({
  accountsSupported: true,
  getSavedAccounts: async () => [
    { userId: "1", username: "Ada" },
    { userId: "2", username: "Ece" },
  ],
  switchToAccount: jest.fn(async () => true),
}));
jest.mock("@/lib/admin-access", () => ({ onAdminAccessChange: () => () => {} }));
jest.mock("@/lib/episode-talk", () => ({
  getEpisodeTalks: async () => [
    { season: 1, episode: 2, count: 3 },
    { season: 2, episode: 2, count: 8 },
  ],
}));
jest.mock("@/lib/community", () => ({ ...jest.requireActual("@/lib/community"), getCreationUpdates: async () => [] }));
jest.mock("expo-web-browser", () => ({ openBrowserAsync: jest.fn() }));
jest.mock("@/lib/person-follows", () => ({
  getPersonFollow: async () => ({ followers: 0, following: false }),
  followPerson: jest.fn(async () => {}),
}));
jest.mock("@/lib/ads", () => ({
  getFeaturedCreations: async () => [{ id: "1", placementId: "p", title: "Film A", kind: "film" }],
  logAdEvent: jest.fn(),
}));
jest.mock("@/providers/unread-provider", () => ({ useUnread: () => ({ incoming: [] }) }));
jest.mock("@/lib/group-invite", () => ({ shareGroupInvite: jest.fn(async () => {}) }));
jest.mock("@/lib/lists", () => ({ getUserLists: async () => [] }));
jest.mock("@/lib/memes", () => ({
  ...jest.requireActual("@/lib/memes"),
  getMeme: async () => null,
  getStarredMemes: async () => [],
}));
it("components/account-switcher · diğer hesaba geçiş", async () => {
  const M = require("@/components/account-switcher");
  await render(<M.AccountSwitcher currentUserId="1" onDone={fn} />);
  await press("Ece");
  expect(fn).toHaveBeenCalledTimes(1);
  expect(require("@/lib/accounts").switchToAccount).toHaveBeenCalledWith(expect.objectContaining({ userId: "2" }));
});
it("components/add-to-list-button · liste seçiciyi kapatma", async () => {
  const M = require("@/components/add-to-list-button");
  await render(<M.AddToListButton mediaId="1" title="Test" />);
  await press(t("addToList.title"));
  await tap(t("common.close"));
  expect(s.queryByLabelText(t("common.close"))).toBeNull();
});
it("components/admin-ai-costs · farklı rapor dönemleri", async () => {
  const M = require("@/components/admin-ai-costs");
  await render(<M.AdminAiCosts />);
  expect(mockDb.call("rpc:admin_ai_costs").first("rpc")).toEqual({ p_days: 30 });
  expect(mockDb.call("rpc:admin_ai_top_users").first("rpc")).toEqual({ p_days: 7 });
});
it("components/admin-feature-panel · yetkisiz kullanıcı paneli göremez", async () => {
  const M = require("@/components/admin-feature-panel");
  mockDb.respond("rpc:is_admin", { data: false });
  await render(<M.AdminFeaturePanel creationId="1" />);
  expect(mockDb.count("rpc:is_admin")).toBe(1);
  expect(s.toJSON()).toBeNull();
});
it("components/admin-provider-alerts · uyarı yoksa hizmetler sağlıklı görünür", async () => {
  const M = require("@/components/admin-provider-alerts");
  mockDb.respond("rpc:admin_provider_alerts", { data: [] });
  await render(<M.AdminProviderAlerts />);
  expect(await s.findByText(t("adminProviders.none"))).toBeTruthy();
});
it("components/ai-report-button · şikayet gerekçesini sorar", async () => {
  const M = require("@/components/ai-report-button");
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  try {
    await render(<M.AiReportButton feature="assistant" output="deneme" />);
    await tap(t("aiReport.button"));
    expect(alert).toHaveBeenCalledWith(
      t("aiReport.title"),
      expect.any(String),
      expect.arrayContaining([expect.objectContaining({ style: "cancel" })]),
    );
  } finally {
    alert.mockRestore();
  }
});
it("components/book-stores · başlık ve yazar tek sorgu olarak kodlanır", async () => {
  const M = require("@/components/book-stores");
  await render(<M.BookStores title="Çay & Su" author="Ada" />);
  await press(t("bookStores.compare"));
  expect(require("expo-web-browser").openBrowserAsync).toHaveBeenCalledWith(
    "https://www.akakce.com/arama/?q=%C3%87ay%20%26%20Su%20Ada",
  );
});
it("components/chat-picker · iptalde alıcı seçilmez", async () => {
  const M = require("@/components/chat-picker");
  const pick = jest.fn();
  await render(<M.ChatPicker title="Test" onClose={fn} onPick={pick} />);
  await tap(t("common.close"));
  expect(fn).toHaveBeenCalledTimes(1);
  expect(pick).not.toHaveBeenCalled();
});
it("components/community-tile · yeni eser önce gelir", async () => {
  const M = require("@/components/community-tile");
  const items = [{ createdAt: "2025-01-01" }, { createdAt: "2026-01-01" }];
  expect(M.mergeEntries(items, []).map((x: { at: string }) => x.at)).toEqual(["2026-01-01", "2025-01-01"]);
  expect(items[0].createdAt).toBe("2025-01-01");
});
it("components/creation-extras-editor · ilk bağlantıyı silmek diğerini korur", async () => {
  const M = require("@/components/creation-extras-editor");
  await render(<M.CreationExtrasEditor value={{ links: ["a", "b"], gallery: [], credits: [] }} onChange={fn} />);
  await fire.press(s.getAllByLabelText(t("common.delete"))[0]);
  expect(fn).toHaveBeenCalledWith(expect.objectContaining({ links: ["b"] }));
});
it("components/creation-extras · kısa video adresi ve eksik kimlik", async () => {
  const M = require("@/components/creation-extras");
  expect(M.youtubeId("https://youtu.be/12345678901?t=3")).toBe("12345678901");
  expect(M.youtubeId("https://youtu.be/123")).toBeNull();
});
it("components/creation-updates · ilk güncellemeyi başlatma", async () => {
  const M = require("@/components/creation-updates");
  await render(<M.CreationUpdates creationId="1" mine />);
  await press(t("creationUpdates.add"));
  expect(s.getByPlaceholderText(t("creationUpdates.bodyPlaceholder"))).toBeTruthy();
});
it("components/deals-shelf · fırsat yokken raf ayrılmaz", async () => {
  const M = require("@/components/deals-shelf");
  mockDb.respond("rpc:my_deals", { data: [] });
  await render(<M.DealsShelf />);
  expect(mockDb.count("rpc:my_deals")).toBe(1);
  expect(s.toJSON()).toBeNull();
});
it("components/dub-editor · video olmadan kayıt yapılamaz", async () => {
  const M = require("@/components/dub-editor");
  await render(<M.DubEditor videos={[]} value={null} onChange={fn} />);
  expect(s.getByText(t("dubEditor.noVideo"))).toBeTruthy();
});
it("components/episode-talk-link · aynı bölümde doğru sezonun yorum sayısı", async () => {
  const M = require("@/components/episode-talk-link");
  await render(<M.EpisodeTalkLink mediaId="a" season={2} episode={2} />);
  expect(await s.findByText(t("episodeTalk.comments", { count: 8 }))).toBeTruthy();
});
it("components/featured-strip · gösterim ve tıklama ayrı kaydedilir", async () => {
  const M = require("@/components/featured-strip");
  await render(<M.FeaturedStrip />);
  await press("Film A");
  expect(require("@/lib/ads").logAdEvent.mock.calls).toEqual([
    ["p", "view"],
    ["p", "click"],
  ]);
});
it("components/follow-person-button · takip düğmesi ve sayaç güncellenir", async () => {
  const M = require("@/components/follow-person-button");
  await render(<M.FollowPersonButton person={{ id: "ol:123", name: "Ada" }} />);
  await press(t("followPerson.follow"));
  expect(await s.findByText(t("followPerson.following"))).toBeTruthy();
  expect(s.getByText(t("followPerson.followers", { count: "1" }))).toBeTruthy();
});
it("components/group-invite · davet bağlantısını paylaşmak kodu yenilemez", async () => {
  const M = require("@/components/group-invite");
  await render(<M.GroupInvite groupId="g" name="Kitap" />);
  expect(s.queryByText(t("groupInvite.reset"))).toBeNull();
  await press(t("groupInvite.action"));
  expect(require("@/lib/group-invite").shareGroupInvite).toHaveBeenCalledWith("g", "Kitap");
});
it("components/groups-list · boş gruplarda oluşturma seçeneği kalır", async () => {
  const M = require("@/components/groups-list");
  await render(<M.GroupsList groups={[]} onLongPress={fn} />);
  expect(s.getByText(t("groupsList.empty"))).toBeTruthy();
  expect(s.getByText(t("groupsList.newGroup"))).toBeTruthy();
});
it("components/help-button · yardım doğru konuyu açar", async () => {
  const M = require("@/components/help-button");
  await render(<M.HelpButton topic="lists" />);
  await tap(t("guideDemo.help"));
  expect(require("expo-router").router.push).toHaveBeenCalledWith({ pathname: "/guide", params: { topic: "lists" } });
});
it("components/inbox-results · yüklerken sonuç yok mesajı verilmez", async () => {
  const M = require("@/components/inbox-results");
  await render(<M.InboxResults groups={[]} people={[]} />);
  expect(s.getByText(t("inbox.noMatch"))).toBeTruthy();
  await s.rerender(<M.InboxResults groups={[]} people={[]} loading />);
  expect(s.queryByText(t("inbox.noMatch"))).toBeNull();
});
it("components/incoming-recommendations · okunmamış öneri yoksa raf gizlenir", async () => {
  const M = require("@/components/incoming-recommendations");
  await render(<M.IncomingRecommendations />);
  expect(s.toJSON()).toBeNull();
});
it("components/just-posted · paylaşım bildirimini kapatma", async () => {
  const M = require("@/components/just-posted");
  await render(<M.JustPosted memeId="m" onClose={fn} />);
  await tap(t("common.close"));
  expect(fn).toHaveBeenCalledTimes(1);
});
it("components/legal-page · geçmiş yoksa ana sayfaya döner", async () => {
  const M = require("@/components/legal-page");
  await render(<M.LegalPage id="terms" />);
  await tap(t("common.a11y.back"));
  expect(require("expo-router").router.replace).toHaveBeenCalledWith("/");
});
it("components/lists-shelf · boş rafta yalnızca sahibi liste oluşturabilir", async () => {
  const M = require("@/components/lists-shelf");
  await render(<M.ListsShelf userId="a" title="Listeler" />);
  expect(s.toJSON()).toBeNull();
  await s.rerender(<M.ListsShelf userId="a" title="Listeler" own />);
  expect(s.getByText(t("listsShelf.newList"))).toBeTruthy();
});
it("components/meme-editor/advanced-panel · çerçeveyi kaldırma", async () => {
  const M = require("@/components/meme-editor/advanced-panel");
  await render(<M.AdvancedPanel pro setFrame={fn} />);
  await tap(t("common.a11y.noFrame"));
  expect(fn).toHaveBeenCalledWith(null);
});
it("components/meme-editor/clip-panel · ikinci kapağın dizini", async () => {
  const M = require("@/components/meme-editor/clip-panel");
  await render(
    <M.ClipPanel mode="dub" pro dub={{ youtubeId: "a", start: 0, end: 5 }} draft={{ overlays: [] }} patch={fn} />,
  );
  await tap(t("common.a11y.coverOption", { n: 2 }));
  expect(fn).toHaveBeenCalledWith({ cover: 1 });
});
it("components/meme-editor/crop-bar · sıfırlama düzenlemeyi bitirir", async () => {
  const M = require("@/components/meme-editor/crop-bar");
  const look = { cropEditing: true, setRegion: fn, setCropEditing: jest.fn() };
  await render(<M.CropBar look={look} />);
  await press(t("memeFx.cropReset"));
  expect(fn).toHaveBeenCalledWith(null);
  expect(look.setCropEditing).toHaveBeenCalledWith(false);
});
it("components/meme-editor/layer-tools · yeni katman düzenlemeye açılır", async () => {
  const M = require("@/components/meme-editor/layer-tools");
  const canvas = { add: jest.fn(() => "id"), setEditing: fn };
  await render(<M.LayerTools canvas={canvas} />);
  await press(t("memeNew.toolText"));
  expect(canvas.add).toHaveBeenCalledWith(expect.objectContaining({ kind: "text" }));
  expect(fn).toHaveBeenCalledWith("id");
});
it("components/meme-editor/scene-picker · ikinci sahne doğru görseli seçer", async () => {
  const M = require("@/components/meme-editor/scene-picker");
  const source = { images: [{ url: "x" }, { url: "y" }], pickImage: fn };
  await render(<M.ScenePicker source={source} />);
  await tap(t("common.a11y.sceneOption", { n: 2 }));
  expect(fn).toHaveBeenCalledWith({ url: "y" });
});
it("components/meme-editor/stage · boş sahne galeriye yönlendirir", async () => {
  const M = require("@/components/meme-editor/stage");
  await render(<M.Stage source={{ images: [] }} mode="image" />);
  expect(s.getByText(t("memeNew.pickFromGallery"))).toBeTruthy();
});
it("components/meme-editor/template-row · klasik şablon ücretsiz seçilebilir", async () => {
  const M = require("@/components/meme-editor/template-row");
  const tpl = require("@/lib/editor-presets").TEMPLATES.find((v: { key: string }) => v.key === "classic");
  await render(<M.TemplateRow pro={false} onSelect={fn} />);
  await press(t(tpl.label));
  expect(fn).toHaveBeenCalledWith(tpl);
});
it("components/meme-editor/use-source · sahneyi değiştirme", async () => {
  const M = require("@/components/meme-editor/use-source");
  const { result } = await renderHook(() => M.useSource({ start: { url: "x" }, onError: fn }));
  await act(() => result.current.pickImage({ url: "y" }));
  expect(result.current.picked.url).toBe("y");
});
it("components/meme-picker · iptal paylaşım yapmaz", async () => {
  const M = require("@/components/meme-picker");
  const pick = jest.fn();
  await render(<M.MemePicker visible onClose={fn} onPick={pick} />);
  await tap(t("common.close"));
  expect(fn).toHaveBeenCalledTimes(1);
  expect(pick).not.toHaveBeenCalled();
});
it("components/meme-view · dış çizgili yazıda ters kontrast", async () => {
  const M = require("@/components/meme-view");
  expect(M.captionFontStyle("outline", 24, "#000000")).toMatchObject({ color: "#ffffff", textShadowColor: "#000000" });
  expect(M.captionFontStyle("meme", 24, "#000000").color).toBe("#000000");
});
it("components/meme-voice · ses bağlantısı yoksa oynatıcı açılmaz", async () => {
  const M = require("@/components/meme-voice");
  await render(<M.MemeVoice audio={{ url: null }} />);
  expect(s.toJSON()).toBeNull();
});
it("components/memes-section · aynı sahnenin farklı adresleri birleşir", async () => {
  const M = require("@/components/memes-section");
  const a = { id: "a", imageUrl: "x" },
    b = { id: "b", imageUrl: "y", scene: "k" };
  expect(M.groupByScene([a, b], new Map([["a", "k"]]))).toEqual([{ scene: "k", count: 2, meme: a }]);
});
it("components/message-reactions · yalnızca seçilen tepki iletilir", async () => {
  const M = require("@/components/message-reactions");
  await render(<M.ReactionPicker options={["💗", "👍"]} mine={[]} onPick={fn} onMore={jest.fn()} />);
  await tap(t("messageReactions.react", { emoji: "👍" }));
  expect(fn.mock.calls).toEqual([["👍"]]);
});
