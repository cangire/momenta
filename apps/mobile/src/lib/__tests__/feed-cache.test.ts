import AsyncStorage from "@react-native-async-storage/async-storage";
import type { FeedItem } from "@momenta/shared";

import { clearCachedFeed, loadCachedFeed, saveCachedFeed } from "@/lib/feed-cache";

const page = (id: string) => [{ kind: "post", post: { id } }] as unknown as FeedItem[];

beforeEach(() => clearCachedFeed());
afterEach(() => jest.restoreAllMocks());

it("iki sekme birbirini ezmeden saklanır, çıkışta silinir", async () => {
  await Promise.all([saveCachedFeed("me", { forYou: page("a") }), saveCachedFeed("me", { following: page("b") })]);
  expect(await loadCachedFeed("me")).toEqual({ forYou: page("a"), following: page("b") });
  await clearCachedFeed();
  expect(await loadCachedFeed("me")).toEqual({});
});

it("başka hesaba, eskimiş ya da bozuk kayda bakılmaz", async () => {
  await saveCachedFeed("me", { forYou: page("a") });
  expect(await loadCachedFeed("baska")).toEqual({});
  jest.spyOn(Date, "now").mockReturnValue(Date.now() + 4 * 24 * 60 * 60_000);
  expect(await loadCachedFeed("me")).toEqual({});
  await AsyncStorage.setItem("momenta.feed.v1", "{bozuk");
  expect(await loadCachedFeed("me")).toEqual({});
});
