import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { PeopleStrip, PeopleSuggestions, reasonText } from "@/components/people-suggestions";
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
  { id: "u1", username: "ali", displayName: "Ali", avatarUrl: null, common: 2, reason: null },
  { id: "u2", username: "ayse", displayName: null, avatarUrl: null, common: 0, reason: null },
];

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(follow).mockImplementation(() => Promise.resolve("following"));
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

describe("takip düğmesi beklemeden değişir", () => {
  // Sunucu cevabı testin sonunda gelir: o ana kadar düğme iyimser durumda kalmalı.
  let resolvers: ((v: "following") => void)[] = [];
  const slowFollow = () =>
    jest.mocked(follow).mockImplementation(() => new Promise((r) => resolvers.push(r as (v: "following") => void)));
  beforeEach(() => {
    resolvers = [];
  });

  it("sunucu cevabı gelmeden 'takip ediliyor' olur; aynı anda iki kişi takip edilebilir", async () => {
    slowFollow();
    await render(<PeopleStrip />);
    await waitFor(() => expect(screen.getAllByText(t("userScreen.follow"))).toHaveLength(2));
    fireEvent.press(screen.getAllByText(t("userScreen.follow"))[0]);
    await waitFor(() => expect(screen.getByText(t("userScreen.followingBtn"))).toBeTruthy());
    expect(resolvers).toHaveLength(1);
    fireEvent.press(screen.getByText(t("userScreen.follow")));
    await waitFor(() => expect(screen.getAllByText(t("userScreen.followingBtn"))).toHaveLength(2));
    expect(follow).toHaveBeenCalledTimes(2);
    resolvers.forEach((r) => r("following"));
  });

  it("cevap beklenirken aynı kişiye ikinci basış yok sayılır", async () => {
    slowFollow();
    await render(<PeopleStrip />);
    await waitFor(() => expect(screen.getAllByText(t("userScreen.follow"))).toHaveLength(2));
    fireEvent.press(screen.getAllByText(t("userScreen.follow"))[0]);
    await waitFor(() => expect(screen.getByText(t("userScreen.followingBtn"))).toBeTruthy());
    fireEvent.press(screen.getByText(t("userScreen.followingBtn")));
    await waitFor(() => expect(screen.getByText(t("userScreen.followingBtn"))).toBeTruthy());
    expect(unfollow).not.toHaveBeenCalled();
    resolvers.forEach((r) => r("following"));
  });

  it("hata olursa eski hâline döner", async () => {
    jest.mocked(follow).mockRejectedValueOnce(new Error("ağ"));
    await render(<PeopleStrip />);
    await waitFor(() => expect(screen.getAllByText(t("userScreen.follow"))).toHaveLength(2));
    await fireEvent.press(screen.getAllByText(t("userScreen.follow"))[0]);
    await waitFor(() => expect(screen.getAllByText(t("userScreen.follow"))).toHaveLength(2));
    expect(screen.queryByText(t("userScreen.followingBtn"))).toBeNull();
  });
});

describe("neden önerildi", () => {
  const game = { kind: "title", type: "game", value: "GTA VI", now: true } as const;

  it("listede ve şeritte görünür; ortak sayısı listede kalır", async () => {
    jest.mocked(suggestPeople).mockResolvedValue([{ ...people[0], reason: game }]);
    const text = t("feed.suggestBothPlay", { value: "GTA VI" });
    const list = await render(<PeopleSuggestions />);
    await waitFor(() => expect(screen.getByText(text)).toBeTruthy());
    expect(screen.getByText(new RegExp(t("feed.suggestCommon", { count: 2 })))).toBeTruthy();
    await list.unmount();
    await render(<PeopleStrip />);
    await waitFor(() => expect(screen.getByText(text)).toBeTruthy());
  });

  it("türe göre metin", () => {
    expect(reasonText(null)).toBeNull();
    expect(reasonText({ ...game, now: false })).toBe(t("feed.suggestShared", { value: "GTA VI" }));
    expect(reasonText({ ...game, type: "tv" })).toBe(t("feed.suggestBothWatch", { value: "GTA VI" }));
    expect(reasonText({ ...game, type: "manga" })).toBe(t("feed.suggestBothRead", { value: "GTA VI" }));
    expect(reasonText({ kind: "artist", type: "music", value: "BLOK3", now: false })).toBe(
      t("feed.suggestBothListen", { value: "BLOK3" }),
    );
    expect(reasonText({ kind: "genre", type: "movie", value: "Korku", now: false })).toContain("Korku");
  });
});
