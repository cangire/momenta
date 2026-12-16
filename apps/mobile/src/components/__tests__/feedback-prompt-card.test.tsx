import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { FeedbackPromptCard } from "@/components/feedback-prompt-card";
import { checkFeedbackPrompt, snoozeFeedbackPrompt } from "@/lib/feedback-prompt";
import { t } from "@/lib/i18n";

const mockPush = jest.fn();
jest.mock("expo-router", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { useEffect } = require("react");
  return {
    router: { push: (...a: unknown[]) => mockPush(...a) },
    useFocusEffect: (cb: () => void) => useEffect(cb, [cb]),
  };
});
jest.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ session: { user: { id: "me" } } }) }));
jest.mock("@/lib/usage", () => ({ trackEvent: jest.fn() }));
jest.mock("@/lib/feedback-prompt", () => ({
  ...jest.requireActual("@/lib/feedback-prompt"),
  checkFeedbackPrompt: jest.fn(() => Promise.resolve(true)),
  snoozeFeedbackPrompt: jest.fn(() => Promise.resolve()),
}));

beforeEach(() => jest.clearAllMocks());

it("zamanı gelmediyse görünmez", async () => {
  jest.mocked(checkFeedbackPrompt).mockResolvedValueOnce(false);
  await render(<FeedbackPromptCard />);
  await waitFor(() => expect(checkFeedbackPrompt).toHaveBeenCalledWith("me"));
  expect(screen.queryByTestId("feedback-prompt")).toBeNull();
});

it("seçenek formu doğru türle açar ve 60 gün erteler", async () => {
  await render(<FeedbackPromptCard />);
  await waitFor(() => expect(screen.getByText(t("feedbackPrompt.title"))).toBeTruthy());
  await fireEvent.press(screen.getByText(t("feedbackPrompt.bad")));
  expect(mockPush).toHaveBeenCalledWith({ pathname: "/feedback", params: { kind: "bug", mood: "bad" } });
  expect(snoozeFeedbackPrompt).toHaveBeenCalledWith("me", true);
  expect(screen.queryByTestId("feedback-prompt")).toBeNull();
});

it("kapatınca 30 gün erteler, forma gitmez", async () => {
  await render(<FeedbackPromptCard />);
  await waitFor(() => expect(screen.getByLabelText(t("feedbackPrompt.close"))).toBeTruthy());
  await fireEvent.press(screen.getByLabelText(t("feedbackPrompt.close")));
  expect(snoozeFeedbackPrompt).toHaveBeenCalledWith("me", false);
  expect(mockPush).not.toHaveBeenCalled();
  expect(screen.queryByTestId("feedback-prompt")).toBeNull();
});
