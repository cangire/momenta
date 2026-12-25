import { fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";

import { HowToLink } from "@/components/how-to-link";
import { guideDemo } from "@/lib/guide-demos";
import { t } from "@/lib/i18n";

jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));

it.each(["memes", "community"])("rehberi ekranın konusunda açar (%s)", async (topic) => {
  await render(<HowToLink topic={topic} />);
  await fireEvent.press(screen.getByText(t("guideDemo.howTo")));
  expect(router.push).toHaveBeenLastCalledWith({ pathname: "/guide", params: { topic } });
  expect(guideDemo(topic)!.length).toBeGreaterThanOrEqual(3);
});
