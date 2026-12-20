import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { PeopleStrip, PeopleSuggestions } from "@/components/people-suggestions";
import { t } from "@/lib/i18n";
import { follow, suggestPeople, unfollow } from "@/lib/social";

const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  Link: ({ children }: { children: unknown }) => children,
  router: { push: (href: string) => mockPush(href) },
}));
jest.mock("@/components/people-row", () => ({ PersonAvatar: () => null }));
jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("@/lib/report-error", () => ({ logError: jest.fn() }));
jest.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ session: { user: { id: "me" } } }) }));
jest.mock("@/lib/social", () => ({
  suggestPeople: jest.fn(),
  follow: jest.fn(() => Promise.resolve("following")),
  unfollow: jest.fn(() => Promise.resolve()),
}));

const people = [
  { id: "u1", username: "ali", displayName: "Ali", avatarUrl: null, common: 2 },
  { id: "u2", username: "ayse", displayName: null, avatarUrl: null, common: 0 },
];

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(suggestPeople).mockResolvedValue(people);
});

it("önerilen kişileri ortak içerik sayısıyla gösterir", async () => {
  await render(<PeopleSuggestions />);
  await waitFor(() => expect(screen.getByText(t("feed.suggestTitle"))).toBeTruthy());
  expect(screen.getByText("Ali")).toBeTruthy();
  expect(screen.getByText(new RegExp(t("feed.suggestCommon", { count: 2 })))).toBeTruthy();
  expect(screen.getByText("ayse")).toBeTruthy();
  expect(suggestPeople).toHaveBeenCalledWith(8);
});

it("takip et → takip ediliyor; yeniden basınca takipten çıkar; akışı yeniler", async () => {
  const onFollowed = jest.fn();
  await render(<PeopleSuggestions onFollowed={onFollowed} />);
  await waitFor(() => expect(screen.getAllByText(t("userScreen.follow"))).toHaveLength(2));
  await fireEvent.press(screen.getAllByText(t("userScreen.follow"))[0]);
  await waitFor(() => expect(screen.getByText(t("userScreen.followingBtn"))).toBeTruthy());
  expect(follow).toHaveBeenCalledWith("me", "u1");
  expect(onFollowed).toHaveBeenCalledTimes(1);

  await fireEvent.press(screen.getByText(t("userScreen.followingBtn")));
  await waitFor(() => expect(screen.getAllByText(t("userScreen.follow"))).toHaveLength(2));
  expect(unfollow).toHaveBeenCalledWith("me", "u1");
  expect(onFollowed).toHaveBeenCalledTimes(2);
});

it("gizli hesapsa 'istek gönderildi' gösterir", async () => {
  jest.mocked(follow).mockResolvedValueOnce("requested");
  await render(<PeopleSuggestions />);
  await waitFor(() => expect(screen.getAllByText(t("userScreen.follow"))).toHaveLength(2));
  await fireEvent.press(screen.getAllByText(t("userScreen.follow"))[1]);
  await waitFor(() => expect(screen.getByText(t("userScreen.requested"))).toBeTruthy());
});

it("öneri yoksa ya da yüklenemezse hiçbir şey göstermez", async () => {
  jest.mocked(suggestPeople).mockRejectedValueOnce(new Error("ağ"));
  await render(<PeopleSuggestions />);
  await waitFor(() => expect(screen.queryByTestId("people-suggestions")).toBeNull());
  expect(screen.queryByText(t("feed.suggestTitle"))).toBeNull();
});

describe("PeopleStrip (akıştaki yatay şerit)", () => {
  it("kişileri ortak içerikle ya da kullanıcı adıyla gösterir; Tümü Arkadaşlarını bul'a gider", async () => {
    await render(<PeopleStrip />);
    await waitFor(() => expect(screen.getByTestId("people-strip")).toBeTruthy());
    expect(suggestPeople).toHaveBeenCalledWith(10);
    expect(screen.getByText("Ali")).toBeTruthy();
    expect(screen.getByText(t("feed.suggestCommon", { count: 2 }))).toBeTruthy();
    expect(screen.getByText("@ayse")).toBeTruthy();
    await fireEvent.press(screen.getByText(t("feed.suggestAll")));
    expect(mockPush).toHaveBeenCalledWith("/find-friends");
  });

  it("takip et düğmesi yerinde takip ediyor olur", async () => {
    await render(<PeopleStrip />);
    await waitFor(() => expect(screen.getAllByText(t("userScreen.follow"))).toHaveLength(2));
    await fireEvent.press(screen.getAllByText(t("userScreen.follow"))[0]);
    await waitFor(() => expect(screen.getByText(t("userScreen.followingBtn"))).toBeTruthy());
    expect(follow).toHaveBeenCalledWith("me", "u1");
  });

  it("öneri yoksa hiçbir şey göstermez", async () => {
    jest.mocked(suggestPeople).mockResolvedValue([]);
    await render(<PeopleStrip />);
    await waitFor(() => expect(suggestPeople).toHaveBeenCalled());
    expect(screen.queryByTestId("people-strip")).toBeNull();
  });
});
