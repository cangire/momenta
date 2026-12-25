import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Text } from "react-native";

import { useLeaveGuard } from "@/components/leave-guard";
import { t } from "@/lib/i18n";

const mockDisable = jest.fn();
let mockOn = false;
let mockBlocked: (o: { repeat: () => void }) => void = () => {};
jest.mock("expo-router", () => ({
  usePreventRemove: (on: boolean, cb: typeof mockBlocked) => {
    mockOn = on;
    mockBlocked = cb;
    return mockDisable;
  },
}));

const go = jest.fn();
function Probe({ dirty }: { dirty: boolean }) {
  const { guard, leave } = useLeaveGuard(dirty);
  return (
    <>
      <Text onPress={() => leave(go)}>kaydet</Text>
      {guard}
    </>
  );
}
beforeEach(() => jest.clearAllMocks());

it("değişiklik yoksa sormaz", async () => {
  await render(<Probe dirty={false} />);
  expect(mockOn).toBe(false);
});

it("değişiklik varsa sorar: kalınca bir şey olmaz, çıkınca kaldığı yerden geri gider", async () => {
  await render(<Probe dirty />);
  expect(mockOn).toBe(true);
  const repeat = jest.fn();
  await act(async () => mockBlocked({ repeat }));
  await fireEvent.press(screen.getByText(t("leaveGuard.stay")));
  expect(repeat).not.toHaveBeenCalled();
  expect(screen.queryByText(t("leaveGuard.title"))).toBeNull();
  await act(async () => mockBlocked({ repeat }));
  await fireEvent.press(screen.getByText(t("leaveGuard.leave")));
  expect(repeat).toHaveBeenCalledTimes(1);
  expect(mockOn).toBe(false);
});

it("kaydedince sormadan çıkar", async () => {
  await render(<Probe dirty />);
  await fireEvent.press(screen.getByText("kaydet"));
  expect(mockDisable).toHaveBeenCalled();
  expect(go).toHaveBeenCalledTimes(1);
  expect(mockOn).toBe(false);
});
