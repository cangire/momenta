import { fireEvent, render, screen } from "@testing-library/react-native";
import { Linking, Platform } from "react-native";

import { FileDropHint } from "@/components/file-drop-overlay";
import { WEB_SITE_LABEL, WEB_SITE_URL } from "@/constants/site";
import { t } from "@/lib/i18n";

const originalOS = Platform.OS;
afterEach(() => {
  Platform.OS = originalOS;
  jest.restoreAllMocks();
});

test("telefonda web sürümünü önerir; adrese dokununca site açılır", async () => {
  Platform.OS = "ios";
  const open = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
  await render(<FileDropHint />);
  expect(screen.getByText(new RegExp(t("common.fileDrop.webHintA").trim()))).toBeTruthy();
  await fireEvent.press(screen.getByText(WEB_SITE_LABEL));
  expect(open).toHaveBeenCalledWith(WEB_SITE_URL);
});

test("web'de sürükle-bırak ipucunu gösterir, site bağlantısı yok", async () => {
  Platform.OS = "web";
  await render(<FileDropHint />);
  expect(screen.getByText(t("common.fileDrop.hint"))).toBeTruthy();
  expect(screen.queryByText(WEB_SITE_LABEL)).toBeNull();
});
