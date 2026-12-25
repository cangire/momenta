import { fireEvent, render, screen } from "@testing-library/react-native";

import AdminScreen from "@/app/(app)/admin";
import { t } from "@/lib/i18n";
import { createSupabaseMock } from "@/test-utils/supabase-mock";

const mockDb = createSupabaseMock();
jest.mock("@/lib/supabase", () => ({
  get supabase() {
    return mockDb.supabase;
  },
}));
jest.mock("expo-router", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { useEffect } = require("react");
  return {
    Link: ({ children }: { children: unknown }) => children,
    useFocusEffect: (cb: () => void) => useEffect(cb, [cb]),
  };
});
jest.mock("react-native-safe-area-context", () => ({
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  SafeAreaView: require("react-native").View,
}));

const row = (target_type: string) => ({
  id: "r1",
  created_at: "2026-12-25T00:00:00Z",
  reason: "Taciz veya hakaret",
  target_type,
  target_id: "m1",
  reporter: "Ece",
  target_user: "Mert",
  target_username: "mert",
  review_body: "kötü söz",
  review_media: null,
  report_count: 1,
  meme_image: null,
  meme_text: null,
  ai_status: "violation",
  ai_reason: "Hakaret",
});
beforeEach(() => mockDb.reset());

it("özel mesajda uyarı ve kısıt var, kaldırma yok; kısıt sunucuya gider", async () => {
  mockDb.respond("rpc:admin_reports", { data: [row("message")] }, { data: [] });
  await render(<AdminScreen />);
  expect(await screen.findByText("kötü söz")).toBeTruthy();
  expect(screen.queryByText(t("admin.deleteMessage"))).toBeNull();
  expect(screen.getByText(t("admin.warn"))).toBeTruthy();
  await fireEvent.press(screen.getByText(t("admin.mute")));
  expect(mockDb.call("rpc:admin_sanction").first("rpc")).toEqual({ p_report: "r1", p_action: "mute" });
});

it("grup mesajı kaldırılabilir; yaptırım her türde var", async () => {
  mockDb.respond("rpc:admin_reports", { data: [row("group_message"), { ...row("review"), id: "r2" }] });
  await render(<AdminScreen />);
  expect(await screen.findByText(t("admin.deleteMessage"))).toBeTruthy();
  expect(screen.getAllByText(t("admin.warn"))).toHaveLength(2);
});

it("hesap kapatma ne olacağını anlatıp onay ister", async () => {
  mockDb.respond("rpc:admin_reports", { data: [row("comment")] }, { data: [] });
  await render(<AdminScreen />);
  await fireEvent.press(await screen.findByText(t("admin.account")));
  expect(screen.getByText(t("admin.freeze7"))).toBeTruthy();
  await fireEvent.press(screen.getByText(t("admin.close")));
  expect(screen.getByText(t("admin.closeWarning"))).toBeTruthy();
  expect(mockDb.calls.some((c) => c.target === "rpc:admin_sanction")).toBe(false);
  await fireEvent.press(screen.getByText(t("admin.confirm")));
  expect(mockDb.call("rpc:admin_sanction").first("rpc")).toEqual({ p_report: "r1", p_action: "close" });
});

it("kapalı hesaplar listelenir ve yeniden açılır", async () => {
  mockDb.respond("rpc:admin_closed_accounts", {
    data: [{ user_id: "u1", username: "mert", display_name: null, until: null, created_at: "2026-12-01T12:00:00Z" }],
  });
  await render(<AdminScreen />);
  await fireEvent.press(await screen.findByText(`${t("admin.closedTab")} (1)`));
  expect(screen.getByText("@mert")).toBeTruthy();
  expect(screen.getByText(t("admin.closedUntil", { date: "31 Aralık" }))).toBeTruthy();
  await fireEvent.press(screen.getByText(t("admin.reopen")));
  expect(mockDb.call("rpc:admin_reopen_account").first("rpc")).toEqual({ p_user: "u1" });
});
