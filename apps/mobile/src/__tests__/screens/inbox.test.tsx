import { act, fireEvent, render, screen } from "@testing-library/react-native";

import InboxScreen from "@/app/(app)/inbox";
import { getMyGroups, type GroupSummary } from "@/lib/groups";
import { t } from "@/lib/i18n";
import { getThreads } from "@/lib/social";

jest.mock("react-native-safe-area-context", () => ({
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  SafeAreaView: require("react-native").View,
}));
jest.mock("expo-router", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { useEffect } = require("react");
  return {
    Link: ({ children }: { children: unknown }) => children,
    useLocalSearchParams: () => ({}),
    useFocusEffect: (cb: () => void) => useEffect(cb, [cb]),
  };
});
jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("@/lib/report-error", () => ({ logError: jest.fn() }));
jest.mock("@/lib/social", () => ({ ...jest.requireActual("@/lib/social"), getThreads: jest.fn() }));
jest.mock("@/lib/groups", () => ({ ...jest.requireActual("@/lib/groups"), getMyGroups: jest.fn() }));
const mockAuth = { session: { user: { id: "me" } } };
jest.mock("@/providers/auth-provider", () => ({ useAuth: () => mockAuth }));
const mockUnread = { refresh: () => {} };
jest.mock("@/providers/unread-provider", () => ({ useUnread: () => mockUnread }));
jest.mock("@/components/people-row", () => ({ PersonAvatar: () => null }));
jest.mock("@/components/poster-image", () => ({ PosterImage: () => null }));
jest.mock("@/components/new-chat-sheet", () => ({ NewChatSheet: () => null }));

const thread = (name: string) => ({
  id: `t-${name}`,
  direction: "received",
  createdAt: "2026-12-20T10:00:00Z",
  note: null,
  recReadAt: "2026-12-20T10:00:00Z",
  other: { id: name, username: name.toLowerCase(), displayName: name, avatarUrl: null },
  media: { id: "m", type: "movie", title: "Dune", posterUrl: null, year: 2021 },
  list: null,
  lastMessage: { body: "selam", at: "2026-12-20T10:00:00Z", fromMe: false },
  unread: 0,
});
const group = (name: string): GroupSummary => ({
  id: `g-${name}`,
  name,
  role: "member",
  media: null,
  list: null,
  memberCount: 3,
  memberAvatars: [],
  lastMessage: null,
  unread: 0,
  updatedAt: "2026-12-20T10:00:00Z",
});
const PEOPLE = ["Işıl", "Ayşe", "Umut", "Deniz", "Ece", "Mert"];

async function open(people = PEOPLE, groups: string[] | null = ["Işıklar kulübü", "Film gecesi"]) {
  jest.mocked(getThreads).mockResolvedValue(people.map(thread) as never);
  if (groups) jest.mocked(getMyGroups).mockResolvedValue(groups.map(group));
  else jest.mocked(getMyGroups).mockRejectedValue(new Error("ağ"));
  await render(<InboxScreen />);
  await act(async () => {});
}
const search = (text: string) => fireEvent.changeText(screen.getByPlaceholderText(t("inbox.search")), text);

it("arama kişileri ve grupları tek listede gösterir; silince sekmeler geri gelir", async () => {
  await open();
  expect(screen.queryByText("Film gecesi")).toBeNull();
  await search("isi");
  expect(screen.getByText("Işıl")).toBeTruthy();
  expect(screen.getByText("Işıklar kulübü")).toBeTruthy();
  expect(screen.queryByText("Ayşe")).toBeNull();
  expect(screen.queryByText(t("inbox.newMessage"))).toBeNull();
  await search("");
  expect(screen.getByText("Ayşe")).toBeTruthy();
  expect(screen.queryByText("Işıklar kulübü")).toBeNull();
  expect(screen.getByText(t("inbox.newMessage"))).toBeTruthy();
});

it("Kişiler sekmesindeyken grup adı da bulunur; boş bölümün başlığı yok", async () => {
  await open();
  await search("film");
  expect(screen.getByText("Film gecesi")).toBeTruthy();
  expect(screen.getByText(t("inbox.groups"))).toBeTruthy();
  expect(screen.queryByText(t("inbox.people"))).toBeNull();
  await search("yokböyle");
  expect(screen.getByText(t("inbox.noMatch"))).toBeTruthy();
});

it("gruplar alınamadıysa sonuç yok denmez, yeniden denenir", async () => {
  await open([...PEOPLE, "Can", "Naz"], null);
  await search("film");
  expect(screen.queryByText(t("inbox.noMatch"))).toBeNull();
  jest.mocked(getMyGroups).mockResolvedValue([group("Film gecesi")]);
  await fireEvent.press(screen.getByText(t("common.retry")));
  await act(async () => {});
  expect(screen.getByText("Film gecesi")).toBeTruthy();
});

it("az sohbet varken arama kutusu yok", async () => {
  await open(["Işıl"], ["Film gecesi"]);
  expect(screen.queryByPlaceholderText(t("inbox.search"))).toBeNull();
});
