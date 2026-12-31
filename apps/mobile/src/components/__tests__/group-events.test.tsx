import { render, screen } from "@testing-library/react-native";

import { GroupEvents } from "@/components/group-events";
import { t } from "@/lib/i18n";

jest.mock("expo-router", () => ({ Link: ({ children }: { children: unknown }) => children }));
jest.mock("react-native-safe-area-context", () => ({
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  SafeAreaView: require("react-native").View,
}));
jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("@/lib/report-error", () => ({ logError: jest.fn() }));
jest.mock("@/components/media-link-picker", () => ({ MediaSearchSheet: () => null }));
jest.mock("@/lib/group-events", () => ({
  ...jest.requireActual("@/lib/group-events"),
  getUpcomingEvents: jest.fn(() => Promise.resolve([])),
}));

const props = { groupId: "g1", groupName: "Film gecesi", myId: "me", media: null };

it("anketin kazananı için pencere o içerikle açılır: film izleme planı, kitap tartışma", async () => {
  const view = await render(<GroupEvents {...props} />);
  expect(screen.queryByPlaceholderText(t("groupEvents.defaultTitleMedia", { title: "Dune" }))).toBeNull();
  await view.rerender(<GroupEvents {...props} request={{ id: "a", title: "Dune", type: "movie" }} />);
  expect(screen.getByPlaceholderText(t("groupEvents.defaultTitleMedia", { title: "Dune" }))).toBeTruthy();
  await view.rerender(<GroupEvents {...props} request={{ id: "b", title: "Kürk", type: "book" }} />);
  expect(screen.getByPlaceholderText(t("groupEvents.defaultMeetingMedia", { title: "Kürk" }))).toBeTruthy();
});
