import AsyncStorage from "@react-native-async-storage/async-storage";
import { Share } from "react-native";

import {
  getGroupInvite,
  groupInviteCode,
  joinGroup,
  rememberGroupInvite,
  shareGroupInvite,
  takePendingGroupInvite,
} from "@/lib/group-invite";
import { SHARE_BASE_URL } from "@/lib/share";
import { createSupabaseMock } from "@/test-utils/supabase-mock";

const mockStore = new Map<string, string>();
jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn((k: string) => Promise.resolve(mockStore.get(k) ?? null)),
    setItem: jest.fn((k: string, v: string) => Promise.resolve(void mockStore.set(k, v))),
    removeItem: jest.fn((k: string) => Promise.resolve(void mockStore.delete(k))),
  },
}));
const mockDb = createSupabaseMock();
jest.mock("@/lib/supabase", () => ({
  get supabase() {
    return mockDb.supabase;
  },
}));
jest.mock("@/lib/usage", () => ({ trackEvent: jest.fn() }));

beforeEach(() => {
  mockDb.reset();
  mockStore.clear();
});
afterEach(() => jest.restoreAllMocks());

it("paylaşım metninde grup adı ve bağlantı var", async () => {
  const share = jest.spyOn(Share, "share").mockResolvedValue({ action: "sharedAction", activityType: undefined });
  mockDb.respond("rpc:group_invite_code", { data: "k1" });
  await shareGroupInvite("g1", "Cuma gecesi");
  const { message, url } = share.mock.calls[0][0] as { message: string; url: string };
  expect(url).toBe(`${SHARE_BASE_URL}/s/group/k1`);
  expect(message).toContain("Cuma gecesi");
  expect(message).toContain(url);
});

it("bağlantı alınamazsa paylaşım açılmaz, hata yukarı gider", async () => {
  const share = jest.spyOn(Share, "share").mockResolvedValue({ action: "sharedAction", activityType: undefined });
  mockDb.respond("rpc:group_invite_code", { error: { message: "ağ" } });
  await expect(shareGroupInvite("g1", "Grup")).rejects.toBeTruthy();
  expect(share).not.toHaveBeenCalled();
});

it("yenileme eski bağlantıyı kapatmayı ister", async () => {
  mockDb.respond("rpc:group_invite_code", { data: "k2" });
  expect(await groupInviteCode("g1", true)).toBe("k2");
  expect(mockDb.call("rpc:group_invite_code").first("rpc")).toEqual({ p_group: "g1", p_reset: true });
});

it("önizleme: geçersiz bağlantı null", async () => {
  mockDb.respond("rpc:share_preview", { data: { kind: "group", name: "Kulüp", count: 3 } });
  expect(await getGroupInvite("k1")).toEqual({ name: "Kulüp", count: 3 });
  expect(await getGroupInvite("yok")).toBeNull();
});

it("katılma: grup kimliği ya da anlaşılır neden", async () => {
  mockDb.respond("rpc:join_chat_group", { data: "g1" });
  expect(await joinGroup("k1")).toEqual({ id: "g1" });
  for (const [message, error] of [
    ["invite_invalid", "invalid"],
    ["group_full", "full"],
    ["too_many", "tooMany"],
    ["ağ", "failed"],
  ]) {
    mockDb.respond("rpc:join_chat_group", { error: { message } });
    expect(await joinGroup("k1")).toEqual({ error });
  }
});

it("bekleyen davet bir kez alınır, 7 günden eskisi ve bozuk kayıt yok sayılır", async () => {
  await rememberGroupInvite("k1");
  expect(await takePendingGroupInvite()).toBe("k1");
  expect(await takePendingGroupInvite()).toBeNull();
  await AsyncStorage.setItem(
    "momenta.pendingGroupInvite",
    JSON.stringify({ code: "k1", at: Date.now() - 8 * 86400_000 }),
  );
  expect(await takePendingGroupInvite()).toBeNull();
  await AsyncStorage.setItem("momenta.pendingGroupInvite", "bozuk");
  expect(await takePendingGroupInvite()).toBeNull();
});
