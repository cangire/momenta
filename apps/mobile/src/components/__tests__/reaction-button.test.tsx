import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Animated } from "react-native";

import { ReactionButton } from "@/components/reaction-button";

let mockReduced = false;
jest.mock("@/lib/reduced-motion", () => ({ useReducedMotion: () => mockReduced }));

const onPress = jest.fn();
const like = (active: boolean) => (
  <ReactionButton
    effect="like"
    active={active}
    icon={active ? "heart" : "heart-outline"}
    size={17}
    color="#fff"
    onPress={onPress}
    accessibilityLabel="Beğen"
  />
);
const press = () => act(async () => fireEvent.press(screen.getByLabelText("Beğen")));

let timing: jest.SpyInstance;
beforeEach(() => {
  mockReduced = false;
  onPress.mockClear();
  const run = { start() {}, stop() {}, reset() {} } as unknown as Animated.CompositeAnimation;
  timing = jest.spyOn(Animated, "timing").mockReturnValue(run);
});
afterEach(() => jest.restoreAllMocks());

it("basınca kalp zıplar ve parçacık saçar", async () => {
  await render(like(false));
  await press();
  expect(onPress).toHaveBeenCalledTimes(1);
  await screen.rerender(like(true));
  expect(timing).toHaveBeenCalledTimes(1);
  expect(screen.getAllByTestId("reaction-dot", { includeHiddenElements: true })).toHaveLength(6);
  expect(screen.getByLabelText("Beğen").props.accessibilityState).toMatchObject({ selected: true });
});

it("sayfa yüklenince gelen beğeni durumu oynatılmaz", async () => {
  await render(like(false));
  await screen.rerender(like(true));
  expect(timing).not.toHaveBeenCalled();
});

it("basış durumu değiştirmezse (kilitli gönderi) hareket olmaz", async () => {
  await render(like(false));
  await press();
  await screen.rerender(like(false));
  expect(timing).not.toHaveBeenCalled();
});

it("beğeniyi geri alınca parçacık yok, kısa bir küçülme var", async () => {
  await render(like(true));
  await press();
  await screen.rerender(like(false));
  expect(timing.mock.calls[0][1]).toMatchObject({ duration: 180 });
  expect(screen.queryAllByTestId("reaction-dot", { includeHiddenElements: true })).toHaveLength(0);
});

it("Hareketi Azalt açıksa yalnızca simge değişir", async () => {
  mockReduced = true;
  await render(like(false));
  await press();
  await screen.rerender(like(true));
  expect(timing).not.toHaveBeenCalled();
  expect(screen.queryAllByTestId("reaction-dot", { includeHiddenElements: true })).toHaveLength(0);
});
