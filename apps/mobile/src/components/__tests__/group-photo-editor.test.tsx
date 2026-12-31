import { act, fireEvent, render, screen } from "@testing-library/react-native";
import * as ImagePicker from "expo-image-picker";

import { GroupPhotoEditor } from "@/components/group-photo-editor";
import { setGroupCover, uploadGroupPhoto } from "@/lib/group-photo";
import type { GroupSummary } from "@/lib/groups";
import { t } from "@/lib/i18n";

jest.mock("react-native-safe-area-context", () => ({
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  SafeAreaView: require("react-native").View,
}));
jest.mock("expo-image-picker", () => ({ launchImageLibraryAsync: jest.fn() }));
jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("@/lib/report-error", () => ({ logError: jest.fn() }));
jest.mock("@/lib/group-photo", () => ({
  setGroupCover: jest.fn(() => Promise.resolve()),
  uploadGroupPhoto: jest.fn(() => Promise.resolve()),
  useGroupPhotoUrl: () => "https://imzali",
}));
jest.mock("@/components/poster-image", () => ({ PosterImage: () => null }));
jest.mock("@/components/media-link-picker", () => ({
  MediaSearchSheet: ({ onPick }: { onPick: (m: { id: string }) => void }) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Text } = require("react-native");
    return <Text onPress={() => onPick({ id: "m1" })}>eser-seç</Text>;
  },
}));
jest.mock("@/components/report-sheet", () => ({
  ReportSheet: ({ visible, targetType }: { visible: boolean; targetType: string }) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Text } = require("react-native");
    return visible ? <Text>{`şikâyet:${targetType}`}</Text> : null;
  },
}));

const onChanged = jest.fn(() => Promise.resolve());
const open = (p: Partial<GroupSummary>) =>
  render(
    <GroupPhotoEditor
      group={{ id: "g1", name: "Film", role: "owner", media: null, ...p } as GroupSummary}
      userId="me"
      onChanged={onChanged}
    />,
  );
const pick = async (label: string) => {
  await fireEvent.press(screen.getByLabelText(t("groupPhoto.change")));
  await fireEvent.press(screen.getByText(label));
  await act(async () => jest.advanceTimersByTime(400));
};
const photo = { path: "g1/me-1.jpg", mine: true };
const asset = (fileSize: number) => ({ canceled: false, assets: [{ uri: "u", mimeType: "image/png", fileSize }] });

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers();
});
afterEach(() => jest.useRealTimers());

it("yönetici galeriden seçer; büyük fotoğraf yüklenmez", async () => {
  await open({ role: "admin", photo });
  jest.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValueOnce(asset(9e6) as never);
  await pick(t("groupPhoto.fromGallery"));
  expect(screen.getByText(t("groupPhoto.tooBig"))).toBeTruthy();
  expect(uploadGroupPhoto).not.toHaveBeenCalled();
  jest.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValueOnce(asset(10) as never);
  await pick(t("groupPhoto.fromGallery"));
  expect(uploadGroupPhoto).toHaveBeenCalledWith("g1", "me", { uri: "u", mimeType: "image/png" }, photo.path);
  expect(onChanged).toHaveBeenCalledTimes(1);
});

it("eser kapağı seçilir; kaldırma yalnızca seçilmiş görsel varken", async () => {
  await open({});
  await fireEvent.press(screen.getByLabelText(t("groupPhoto.change")));
  expect(screen.queryByText(t("groupPhoto.remove"))).toBeNull();
  await fireEvent.press(screen.getByText(t("common.cancel")));
  await pick(t("groupPhoto.fromTitle"));
  await fireEvent.press(screen.getByText("eser-seç"));
  expect(setGroupCover).toHaveBeenCalledWith("g1", "m1", undefined);
  await screen.unmount();
  await open({ photo });
  await pick(t("groupPhoto.remove"));
  expect(setGroupCover).toHaveBeenLastCalledWith("g1", undefined, photo.path);
});

it("kaydedilemezse söylenir; kısıtlı hesaba nedeni yazılır", async () => {
  await open({ photo });
  jest.mocked(setGroupCover).mockRejectedValueOnce(new Error("ağ"));
  await pick(t("groupPhoto.remove"));
  expect(screen.getByText(t("groupPhoto.failed"))).toBeTruthy();
  jest.mocked(setGroupCover).mockRejectedValueOnce(new Error("messaging_restricted"));
  await pick(t("groupPhoto.remove"));
  expect(screen.getByText(t("groupPhoto.restricted"))).toBeTruthy();
});

it("üye değiştiremez ama başkasının fotoğrafını şikâyet edebilir; kendi koyduğunu edemez", async () => {
  await open({ role: "member", photo: { ...photo, mine: false } });
  expect(screen.queryByLabelText(t("groupPhoto.change"))).toBeNull();
  await fireEvent.press(screen.getByText(t("groupPhoto.report")));
  expect(screen.getByText("şikâyet:group_photo")).toBeTruthy();
  await screen.unmount();
  await open({ photo });
  expect(screen.queryByText(t("groupPhoto.report"))).toBeNull();
});
