import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import FeedbackScreen from "@/app/(app)/feedback";
import { sendFeedback } from "@/lib/feedback";
import { t } from "@/lib/i18n";

let mockParams: Record<string, string> = {};
jest.mock("expo-router", () => ({
  useFocusEffect: jest.fn(),
  useLocalSearchParams: () => mockParams,
}));
jest.mock("react-native-safe-area-context", () => ({
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  SafeAreaView: require("react-native").View,
}));
jest.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ session: { user: { id: "me" } } }) }));
jest.mock("@/lib/report-error", () => ({ logError: jest.fn() }));
jest.mock("@/lib/haptics", () => ({ success: jest.fn() }));
jest.mock("@/lib/feedback", () => ({
  ...jest.requireActual("@/lib/feedback"),
  sendFeedback: jest.fn(() => Promise.resolve()),
  getMyFeedback: jest.fn(() => Promise.resolve([])),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = {};
});

it("karttan gelince ruh haline göre soru sorar, türü ve ruh halini gönderir", async () => {
  mockParams = { kind: "bug", mood: "bad" };
  await render(<FeedbackScreen />);
  expect(screen.getByText(t("feedbackPrompt.lead.bad"))).toBeTruthy();
  await fireEvent.changeText(screen.getByPlaceholderText(t("feedback.hintBug")), "Kesit paylaşılamadı");
  await fireEvent.press(screen.getByText(t("common.send")));
  await waitFor(() => expect(sendFeedback).toHaveBeenCalledWith("bug", "Kesit paylaşılamadı", { mood: "bad" }));
});

it("doğrudan açılınca eski metin, öneri türü ve ek bağlam yok", async () => {
  mockParams = { mood: "uydurma" };
  await render(<FeedbackScreen />);
  expect(screen.getByText(t("feedback.lead"))).toBeTruthy();
  await fireEvent.changeText(screen.getByPlaceholderText(t("feedback.hintIdea")), "Karanlık tema güzel olur");
  await fireEvent.press(screen.getByText(t("common.send")));
  await waitFor(() => expect(sendFeedback).toHaveBeenCalledWith("idea", "Karanlık tema güzel olur", {}));
});

it("aramada bulunamayan içeriğin adı hazır gelir", async () => {
  mockParams = { missing: "Tutunamayanlar" };
  await render(<FeedbackScreen />);
  expect(screen.getByText(t("feedback.missingLead"))).toBeTruthy();
  const body = t("feedback.missingBody", { title: "Tutunamayanlar" });
  expect(screen.getByDisplayValue(body)).toBeTruthy();
  await fireEvent.press(screen.getByText(t("common.send")));
  await waitFor(() => expect(sendFeedback).toHaveBeenCalledWith("other", body, { missing: "Tutunamayanlar" }));
});
