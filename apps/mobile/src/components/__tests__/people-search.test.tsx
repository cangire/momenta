import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen } from "@testing-library/react-native";

import { PeopleSearch } from "@/components/people-search";
import { t } from "@/lib/i18n";
import { addRecentPerson, getRecentPeople } from "@/lib/recent-people";

jest.mock("expo-router", () => ({
  useFocusEffect: (cb: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require("react").useEffect(cb, [cb]);
  },
}));
jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("@/lib/report-error", () => ({ logError: jest.fn() }));
jest.mock("@/lib/use-debounced", () => ({ useDebounced: (v: string) => v }));
const mockAuth = { session: { user: { id: "me" } } };
jest.mock("@/providers/auth-provider", () => ({ useAuth: () => mockAuth }));
const mockSearch = jest.fn();
const mockFollow = jest.fn();
const mockUnfollow = jest.fn();
const mockBlocked = jest.fn();
jest.mock("@/lib/social", () => ({
  searchUsers: (q: string) => mockSearch(q),
  follow: (me: string, id: string) => mockFollow(me, id),
  getBlockedIds: () => mockBlocked(),
  unfollow: (me: string, id: string) => mockUnfollow(me, id),
}));
jest.mock("@/components/people-suggestions", () => ({
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  PeopleSuggestions: () => require("react").createElement(require("react-native").Text, null, "ÖNERİLER"),
}));
jest.mock("@/components/user-row", () => ({
  UserRow: ({ user, right, onOpen }: { user: { username: string }; right: unknown; onOpen: () => void }) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Text, View } = require("react-native");
    return (
      <View>
        <Text onPress={onOpen}>{`@${user.username}`}</Text>
        {right as never}
      </View>
    );
  },
}));

const person = (id: string, followState = "none", isPrivate = false) => ({
  id,
  username: id,
  displayName: null,
  avatarUrl: null,
  isPrivate,
  followState,
});
const press = (el: Parameters<typeof fireEvent.press>[0]) => act(async () => fireEvent.press(el));

beforeEach(async () => {
  jest.clearAllMocks();
  mockBlocked.mockResolvedValue(new Set());
  await AsyncStorage.clear();
});

it("sonuçta takip düğmesi durumu gösterir; gizli hesaba istek gider, geri alınır", async () => {
  mockSearch.mockResolvedValue([person("ayse", "none", true), person("elif", "following")]);
  mockFollow.mockResolvedValue("requested");
  await render(<PeopleSearch query="e" />);
  expect(mockSearch).not.toHaveBeenCalled();
  await screen.rerender(<PeopleSearch query="el" />);
  expect(await screen.findByText(t("userScreen.followingBtn"))).toBeTruthy();
  await press(screen.getByText(t("userScreen.follow")));
  expect(mockFollow).toHaveBeenCalledWith("me", "ayse");
  await press(screen.getByText(t("userScreen.requested")));
  expect(mockUnfollow).toHaveBeenCalledWith("me", "ayse");
  expect(screen.getByText(t("userScreen.follow"))).toBeTruthy();
});

it("takip olmazsa düğme eski hâline döner", async () => {
  mockSearch.mockResolvedValue([person("ayse")]);
  mockFollow.mockRejectedValue(new Error("ağ"));
  await render(<PeopleSearch query="ayse" />);
  await press(await screen.findByText(t("userScreen.follow")));
  expect(screen.getByText(t("userScreen.follow"))).toBeTruthy();
});

it("arama alınamazsa dönüp durmaz; Tekrar dene yeniden arar", async () => {
  mockSearch.mockRejectedValueOnce(new Error("ağ")).mockResolvedValueOnce([person("ayse")]);
  await render(<PeopleSearch query="ayse" />);
  await press(await screen.findByText(t("common.retry")));
  expect(await screen.findByText("@ayse")).toBeTruthy();
});

it("boşken son baktıkların ve öneriler; açınca başa geçer, tek tek ya da topluca silinir", async () => {
  for (const id of ["a", "b", "c"]) await addRecentPerson("me", person(id));
  await addRecentPerson("baska", person("z"));
  await render(<PeopleSearch query="" />);
  expect((await screen.findAllByText(/^@/)).map((e) => e.props.children)).toEqual(["@c", "@b", "@a"]);
  expect(screen.getByText("ÖNERİLER")).toBeTruthy();
  await press(screen.getByText("@a"));
  expect((await getRecentPeople("me")).map((p) => p.id)).toEqual(["a", "c", "b"]);
  await press(screen.getByLabelText(t("peopleSearch.remove", { name: "b" })));
  expect(screen.queryByText("@b")).toBeNull();
  expect((await getRecentPeople("me")).map((p) => p.id)).toEqual(["a", "c"]);
  await press(screen.getByText(t("peopleSearch.clear")));
  expect(screen.queryByTestId("recent-people")).toBeNull();
  expect(await getRecentPeople("me")).toEqual([]);
  expect(await getRecentPeople("baska")).toHaveLength(1);
});

it("sonradan engellenen son baktıklarında görünmez", async () => {
  for (const id of ["a", "b"]) await addRecentPerson("me", person(id));
  mockBlocked.mockResolvedValue(new Set(["b"]));
  await render(<PeopleSearch query="" />);
  expect(await screen.findByText("@a")).toBeTruthy();
  expect(screen.queryByText("@b")).toBeNull();
});

it("aramadan açılan kişi son baktıklarına girer, en fazla 8 kişi; önerisiz de kullanılır", async () => {
  for (let i = 0; i < 8; i++) await addRecentPerson("me", person(`k${i}`));
  mockSearch.mockResolvedValue([person("ayse")]);
  await render(<PeopleSearch query="ayse" suggest={false} />);
  await press(await screen.findByText("@ayse"));
  const list = await getRecentPeople("me");
  expect(list).toHaveLength(8);
  expect(list[0]).toEqual({ id: "ayse", username: "ayse", displayName: null, avatarUrl: null });
  await screen.rerender(<PeopleSearch query="" suggest={false} />);
  expect(screen.queryByText("ÖNERİLER")).toBeNull();
});
