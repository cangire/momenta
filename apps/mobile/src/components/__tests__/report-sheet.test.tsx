import { fireEvent, render, screen } from "@testing-library/react-native";
import { Keyboard } from "react-native";

import { ReportSheet } from "@/components/report-sheet";
import { t } from "@/lib/i18n";

jest.mock("@/lib/social", () => ({ REPORT_REASONS: ["Spam", "Taciz"], report: jest.fn(), blockUser: jest.fn() }));
jest.mock("@/lib/blocked-store", () => ({ markBlocked: jest.fn() }));
jest.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ session: { user: { id: "u1" } } }) }));

const onClose = jest.fn();
const dismiss = jest.spyOn(Keyboard, "dismiss").mockImplementation(() => {});
const visible = jest.spyOn(Keyboard, "isVisible");

beforeEach(async () => {
  jest.clearAllMocks();
  await render(<ReportSheet visible onClose={onClose} targetType="user" targetId="x" title="Şikâyet et" />);
  await fireEvent.changeText(screen.getByPlaceholderText(t("reportSheet.details")), "sebep");
});

it("yazarken dışarı dokunmak yalnızca klavyeyi kapatır, yazılan kalır", async () => {
  visible.mockReturnValue(true);
  await fireEvent.press(screen.getByTestId("report-backdrop"));
  expect(dismiss).toHaveBeenCalled();
  expect(onClose).not.toHaveBeenCalled();
  expect(screen.getByDisplayValue("sebep")).toBeTruthy();
});

it("klavye kapalıyken dışarı dokunmak pencereyi kapatır", async () => {
  visible.mockReturnValue(false);
  await fireEvent.press(screen.getByTestId("report-backdrop"));
  expect(onClose).toHaveBeenCalled();
});

it("klavyedeki Bitti yeni satır açmaz", () => {
  const input = screen.getByPlaceholderText(t("reportSheet.details"));
  expect(input.props).toMatchObject({ returnKeyType: "done", submitBehavior: "blurAndSubmit" });
});
