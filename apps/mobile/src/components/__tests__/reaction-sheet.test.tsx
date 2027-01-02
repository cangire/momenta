import { fireEvent, render, screen } from "@testing-library/react-native";

import { ReactionSheet } from "@/components/reaction-sheet";
import { t } from "@/lib/i18n";

jest.mock("@expo/vector-icons/Ionicons", () => () => null);
jest.mock("react-native-safe-area-context", () => ({
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  SafeAreaView: require("react-native").View,
}));
jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("@/lib/klipy", () => ({
  klipyAvailable: true,
  klipyCustomerId: () => "c",
  klipyShared: jest.fn(),
  toChatGif: (_: string, i: { preview: { url: string } }) => ({ kind: "sticker", url: i.preview.url }),
}));
jest.mock("@/components/klipy-grid", () => ({
  KlipyGrid: ({ onPick }: { onPick: (i: object, q: string) => void }) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Text } = require("react-native");
    return <Text onPress={() => onPick({ slug: "kedi", preview: { url: "k" } }, "")}>ızgara</Text>;
  },
}));

const onPick = jest.fn();
const onClose = jest.fn();
beforeEach(async () => {
  jest.clearAllMocks();
  await render(<ReactionSheet visible userId="u" onClose={onClose} onPick={onPick} />);
});

it("arayıp emoji seçilir, pencere kapanır", async () => {
  await fireEvent.changeText(screen.getByPlaceholderText(t("messageReactions.search")), "mısır");
  expect(screen.queryByText("👏")).toBeNull();
  await fireEvent.press(screen.getByText("🍿"));
  expect(onPick).toHaveBeenCalledWith("🍿");
  expect(onClose).toHaveBeenCalled();
});

it("eşleşme yoksa söyler", async () => {
  await fireEvent.changeText(screen.getByPlaceholderText(t("messageReactions.search")), "qqq");
  expect(screen.getByText(t("messageReactions.noResults"))).toBeTruthy();
});

it("çıkartma sekmesinden seçilir", async () => {
  await fireEvent.press(screen.getByText(t("memePicker.tabStickers")));
  await fireEvent.press(screen.getByText("ızgara"));
  expect(onPick).toHaveBeenCalledWith({ kind: "sticker", url: "k" });
});
