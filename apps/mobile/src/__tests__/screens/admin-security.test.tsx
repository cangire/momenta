import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Alert, Linking, Text } from "react-native";

import AdminSecurityScreen from "@/app/(app)/admin-security";
import { withAdminGate } from "@/components/admin-gate";
import { t } from "@/lib/i18n";

const mockAccess = jest.fn();
const mockStart = jest.fn();
const mockEnter = jest.fn();
const mockRemove = jest.fn();
jest.mock("@/lib/admin-access", () => ({
  getAdminAccess: () => mockAccess(),
  startEnrollment: () => mockStart(),
  enterCode: (...a: unknown[]) => mockEnter(...a),
  removeMfa: () => mockRemove(),
}));
jest.mock("@expo/vector-icons/Ionicons", () => () => null);
jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  return { useFocusEffect: (fn: () => void) => useEffect(fn, [fn]) };
});

const Gated = withAdminGate(() => <Text>şikâyetler</Text>);
const typeCode = async (code: string) => {
  await fireEvent.changeText(screen.getByLabelText(t("adminMfa.code")), code);
  await fireEvent.press(screen.getByText(t("adminMfa.verify")));
};

beforeEach(() => {
  jest.resetAllMocks();
  mockEnter.mockResolvedValue(null);
});

it("yönetim ekranı kod girilmeden açılmaz", async () => {
  mockAccess.mockResolvedValue("code");
  await render(<Gated />);
  await screen.findByText(t("adminMfa.codeLead"));
  expect(screen.queryByText("şikâyetler")).toBeNull();
  mockEnter.mockResolvedValueOnce("errWrong");
  await typeCode("111111");
  expect(await screen.findByText(t("adminMfa.errWrong"))).toBeTruthy();
  expect(screen.queryByText("şikâyetler")).toBeNull();
  await typeCode("12 34-56");
  expect(await screen.findByText("şikâyetler")).toBeTruthy();
  expect(mockEnter).toHaveBeenLastCalledWith("123456", undefined);
});

it.each(["ok", "setup", null])("kod gerekmiyorsa ekran açılır (%s)", async (a) => {
  mockAccess.mockResolvedValue(a);
  await render(<Gated />);
  expect(await screen.findByText("şikâyetler")).toBeTruthy();
});

it("yönetici olmayana ekran açılmaz", async () => {
  mockAccess.mockResolvedValue("none");
  await render(<Gated />);
  expect(await screen.findByText(t("adminMfa.notAdmin"))).toBeTruthy();
});

it("kurulum: anahtar gösterilir, kod doğrulanınca açık görünür", async () => {
  const open = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined as never);
  mockAccess.mockResolvedValue("setup");
  mockStart.mockResolvedValue({ id: "f1", uri: "otpauth://x", secret: "ABCD", qr: "data:x" });
  await render(<AdminSecurityScreen />);
  await fireEvent.press(await screen.findByText(t("adminMfa.setup")));
  expect(await screen.findByText("ABCD")).toBeTruthy();
  await fireEvent.press(screen.getByText(t("adminMfa.openApp")));
  expect(open).toHaveBeenCalledWith("otpauth://x");
  await typeCode("123456");
  expect(await screen.findByText(t("adminMfa.on"))).toBeTruthy();
  expect(mockEnter).toHaveBeenCalledWith("123456", "f1");
  expect(screen.queryByText("ABCD")).toBeNull();
});

it("kapatmak onay ister", async () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  mockAccess.mockResolvedValue("ok");
  mockRemove.mockResolvedValue(null);
  await render(<AdminSecurityScreen />);
  await fireEvent.press(await screen.findByText(t("adminMfa.remove")));
  expect(mockRemove).not.toHaveBeenCalled();
  alert.mock.calls[0][2]![1].onPress!();
  await waitFor(() => expect(screen.getByText(t("adminMfa.setup"))).toBeTruthy());
});
