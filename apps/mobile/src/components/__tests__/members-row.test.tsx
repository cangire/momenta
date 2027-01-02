import { renderHook, waitFor } from "@testing-library/react-native";

import { isNameStart, useMembers } from "@/components/search/members-row";

jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("@/lib/report-error", () => ({ logError: jest.fn() }));
jest.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ session: null }) }));
const mockSearch = jest.fn();
jest.mock("@/lib/social", () => ({ searchUsers: (q: string) => mockSearch(q) }));

const user = (username: string, displayName: string | null = null, followState = "none") => ({
  id: username,
  username,
  displayName,
  avatarUrl: null,
  followState,
});
beforeEach(() => jest.clearAllMocks());

it("yalnızca kullanıcı adının ya da bir kelimenin başı tutar", () => {
  expect(isNameStart("@IREM", user("irem_k"))).toBe(true);
  expect(isNameStart("cagri", user("x1", "Ali Çağrı"))).toBe(true);
  expect(isNameStart("can gire", user("cangire"))).toBe(true);
  expect(isNameStart("dark", user("lordofdark", "Endark"))).toBe(false);
});

it("en fazla 3 kişi; engellenen ve adı ortadan tutan çıkmaz, 3 harften önce aranmaz", async () => {
  mockSearch.mockResolvedValue([
    user("dark0", null, "blocked"),
    user("adark"),
    ...[1, 2, 3, 4].map((n) => user(`dark${n}`)),
  ]);
  const { result, rerender } = await renderHook(({ q }: { q: string }) => useMembers(q), { initialProps: { q: "da" } });
  expect(mockSearch).not.toHaveBeenCalled();
  await rerender({ q: "dark" });
  await waitFor(() => expect(result.current.map((u) => u.id)).toEqual(["dark1", "dark2", "dark3"]));
});

it("alınamazsa boş kalır", async () => {
  mockSearch.mockRejectedValue(new Error("ağ"));
  const { result } = await renderHook(() => useMembers("dark"));
  expect(result.current).toEqual([]);
});
