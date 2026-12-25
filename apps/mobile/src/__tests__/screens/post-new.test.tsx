import AsyncStorage from "@react-native-async-storage/async-storage";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { router } from "expo-router";

import NewPostScreen from "@/app/(app)/post-new";
import { createPost } from "@/lib/community";
import { draftKey, loadDraft, saveDraft } from "@/lib/drafts";
import { t } from "@/lib/i18n";

let mockParams: { body?: string } = {};
jest.mock("expo-router", () => ({
  router: { back: jest.fn() },
  useLocalSearchParams: () => mockParams,
}));
jest.mock("react-native-safe-area-context", () => ({
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  SafeAreaView: require("react-native").View,
}));
jest.mock("@/components/media-link-picker", () => ({ MediaLinkPicker: () => null }));
jest.mock("@/lib/community", () => ({ createPost: jest.fn() }));

const mockAuth = { session: { user: { id: "me" } } };
jest.mock("@/providers/auth-provider", () => ({ useAuth: () => mockAuth }));

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.clearAllMocks();
  mockParams = {};
});

it("hazır metinle açılır ve o metni paylaşır", async () => {
  mockParams = { body: "Momenta 2026 özetim\n• 2 film izledim" };
  jest.mocked(createPost).mockResolvedValue("p1");
  await render(<NewPostScreen />);
  expect(screen.getByDisplayValue("Momenta 2026 özetim\n• 2 film izledim")).toBeTruthy();
  await fireEvent.press(screen.getByText(t("post.share")));
  await waitFor(() =>
    expect(createPost).toHaveBeenCalledWith({
      body: "Momenta 2026 özetim\n• 2 film izledim",
      mediaId: null,
      hasSpoiler: false,
      followersOnly: false,
    }),
  );
});

it("parametresiz boş açılır", async () => {
  await render(<NewPostScreen />);
  expect(screen.getByPlaceholderText(t("post.placeholder")).props.value).toBe("");
});

it("yarım kalan yazı geri gelir, paylaşınca taslak silinir", async () => {
  const key = draftKey("me", "post");
  await saveDraft(key, "Yarım kalan yazım");
  jest.mocked(createPost).mockResolvedValue("p1");
  await render(<NewPostScreen />);
  await waitFor(() => expect(screen.getByDisplayValue("Yarım kalan yazım")).toBeTruthy());
  expect(screen.getByText(t("draft.restored"))).toBeTruthy();
  await fireEvent.press(screen.getByText(t("post.share")));
  await waitFor(() => expect(router.back).toHaveBeenCalled());
  expect(await loadDraft(key)).toBe("");
});

it("gönderilemezse taslak durur", async () => {
  jest.mocked(createPost).mockRejectedValue(new Error("Network request failed"));
  await render(<NewPostScreen />);
  await fireEvent.changeText(screen.getByPlaceholderText(t("post.placeholder")), "Kaybolmasın");
  await fireEvent.press(screen.getByText(t("post.share")));
  await screen.findByText("Network request failed");
  expect(await loadDraft(draftKey("me", "post"))).toBe("Kaybolmasın");
});
