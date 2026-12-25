import { fireEvent, render, screen } from "@testing-library/react-native";

import GuideScreen from "@/app/(app)/guide";
import { t } from "@/lib/i18n";

let mockParams: { topic?: string } = {};
jest.mock("expo-router", () => ({ router: { push: jest.fn() }, useLocalSearchParams: () => mockParams }));
jest.mock("expo-web-browser", () => ({ openBrowserAsync: jest.fn() }));
beforeEach(() => (mockParams = {}));

it("ilk konu canlandırmasıyla açık gelir; yazılı adımlar istenince açılır", async () => {
  await render(<GuideScreen />);
  expect(screen.getByText(t("guideDemo.library1"))).toBeTruthy();
  expect(screen.queryByText(t("guide.library.step1"))).toBeNull();
  await fireEvent.press(screen.getByText(t("guideDemo.details")));
  expect(screen.getByText(t("guide.library.step1"))).toBeTruthy();
});

it("soru işaretinden gelinen konu üstte ve açık, bir kez görünür", async () => {
  mockParams = { topic: "calendar" };
  await render(<GuideScreen />);
  expect(screen.getByText(t("guideDemo.calendar1"))).toBeTruthy();
  expect(screen.getAllByText(t("guide.calendar.title"))).toHaveLength(1);
});

it("bütün konular bir grupta; canlandırması olmayan konuda adımlar doğrudan görünür", async () => {
  await render(<GuideScreen />);
  const keys =
    "library steam xbox video spotify youtube assistant recommend groups lists social people calendar listen";
  for (const k of `${keys} reels memes community voice reading discover types invite data feedback`.split(" ")) {
    expect(screen.getByText(t(`guide.${k}.title` as "guide.library.title"))).toBeTruthy();
  }
  await fireEvent.press(screen.getByText(t("guide.spotify.title")));
  expect(screen.getByText(t("guide.spotify.step1"))).toBeTruthy();
});
