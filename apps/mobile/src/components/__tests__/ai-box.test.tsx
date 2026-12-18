import { fireEvent, render, screen } from "@testing-library/react-native";

import { AiBox } from "@/components/meme-editor/ai-box";
import { t } from "@/lib/i18n";

const mockPush = jest.fn();
jest.mock("expo-router", () => ({ router: { push: (...a: unknown[]) => mockPush(...a) } }));

const props = {
  aiHistory: [],
  undoAi: jest.fn(),
  aiText: "",
  setAiText: jest.fn(),
  aiBusy: false,
  aiReply: null,
  runAi: jest.fn(),
};

it("Üretici değilse komut kutusu yerine kilit ve üyelik bağlantısı", async () => {
  await render(<AiBox {...props} locked />);
  expect(screen.getByText(t("memeFx.aiLocked"))).toBeTruthy();
  expect(screen.queryByText(t("memeFx.aiSend"))).toBeNull();
  fireEvent.press(screen.getByTestId("ai-locked"));
  expect(mockPush).toHaveBeenCalledWith("/membership");
});

it("Üreticide komut kutusu açık", async () => {
  await render(<AiBox {...props} />);
  expect(screen.getByText(t("memeFx.aiSend"))).toBeTruthy();
  expect(screen.queryByTestId("ai-locked")).toBeNull();
});
