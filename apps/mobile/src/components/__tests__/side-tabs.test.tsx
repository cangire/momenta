import { render } from "@testing-library/react-native";

import TabsLayout from "@/app/(app)/(tabs)/_layout";

const mockWide = jest.fn(() => true);
const mockOptions = jest.fn();
jest.mock("expo-router", () => {
  function Tabs({ screenOptions }: { screenOptions: unknown }) {
    mockOptions(screenOptions);
    return null;
  }
  Tabs.Screen = function Screen() {
    return null;
  };
  return { Tabs };
});
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 32, bottom: 0, left: 0, right: 0 }) }));
jest.mock("@/providers/unread-provider", () => ({ useUnread: () => ({ count: 0 }) }));
jest.mock("@/lib/wide-web", () => ({ SIDEBAR_WIDTH: 220, useSideTabs: () => mockWide() }));

const style = async () => {
  await render(<TabsLayout />);
  return mockOptions.mock.lastCall?.[0].tabBarStyle as { paddingTop?: number };
};

describe("sekme menüsü", () => {
  test("tablette sol menü durum çubuğunun altından başlar", async () => {
    expect((await style()).paddingTop).toBe(48);
  });

  test("telefonda alttaki menünün boşluğuna dokunulmaz", async () => {
    mockWide.mockReturnValue(false);
    expect((await style()).paddingTop).toBeUndefined();
  });
});
