import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import NewPostScreen from "@/app/(app)/post-new";
import { createPost } from "@/lib/community";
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

beforeEach(() => {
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
