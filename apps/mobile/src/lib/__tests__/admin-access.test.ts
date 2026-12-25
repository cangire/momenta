import { enterCode, getAdminAccess, onAdminAccessChange, qrImage, removeMfa, startEnrollment } from "@/lib/admin-access";
import { authErrorTr } from "@/lib/auth-errors";
import { t } from "@/lib/i18n";

const mockMfa = {
  listFactors: jest.fn(),
  enroll: jest.fn(),
  unenroll: jest.fn(),
  challengeAndVerify: jest.fn(),
};
const mockRefresh = jest.fn();
const mockRpc = jest.fn();
jest.mock("@/lib/supabase", () => ({
  get supabase() {
    return { rpc: mockRpc, auth: { mfa: mockMfa, refreshSession: mockRefresh } };
  },
}));

const factors = (...all: { id: string; status: string }[]) =>
  mockMfa.listFactors.mockResolvedValue({ data: { all, totp: all.filter((f) => f.status === "verified") } });

beforeEach(() => {
  jest.clearAllMocks();
  mockMfa.unenroll.mockResolvedValue({ error: null });
});

it("bağlantı hatasında null döner (yönetici değil sanılmaz)", async () => {
  mockRpc.mockResolvedValueOnce({ data: null, error: { message: "network" } });
  expect(await getAdminAccess()).toBeNull();
  mockRpc.mockResolvedValueOnce({ data: "code", error: null });
  expect(await getAdminAccess()).toBe("code");
});

it("kurulumdan önce yalnızca yarım kalmış kurulumu siler", async () => {
  factors({ id: "eski", status: "unverified" }, { id: "kurulu", status: "verified" });
  mockMfa.enroll.mockResolvedValue({
    data: { id: "f1", totp: { uri: "otpauth://x", secret: "ABC", qr_code: "data:x" } },
    error: null,
  });
  expect(await startEnrollment()).toEqual({ id: "f1", uri: "otpauth://x", secret: "ABC", qr: "data:x" });
  expect(mockMfa.unenroll.mock.calls).toEqual([[{ factorId: "eski" }]]);
});

it("sunucuda kapalıysa nedenini söyler", async () => {
  factors();
  mockMfa.enroll.mockResolvedValue({ data: null, error: { code: "mfa_totp_enroll_not_enabled" } });
  expect(await startEnrollment()).toBe("errOff");
});

it("kodu kurulu uygulamayla doğrular ve haber verir; yanlış kodda haber vermez", async () => {
  factors({ id: "kurulu", status: "verified" });
  const heard = jest.fn();
  const stop = onAdminAccessChange(heard);
  mockMfa.challengeAndVerify.mockResolvedValueOnce({ error: { code: "mfa_verification_failed", status: 422 } });
  expect(await enterCode("000000")).toBe("errWrong");
  mockMfa.challengeAndVerify.mockResolvedValueOnce({ error: { status: 429 } });
  expect(await enterCode("000000")).toBe("errRate");
  expect(heard).not.toHaveBeenCalled();
  mockMfa.challengeAndVerify.mockResolvedValueOnce({ error: null });
  expect(await enterCode("123456")).toBeNull();
  expect(mockMfa.challengeAndVerify).toHaveBeenLastCalledWith({ factorId: "kurulu", code: "123456" });
  expect(heard).toHaveBeenCalledTimes(1);
  stop();
});

it("kapatınca oturum yenilenir", async () => {
  factors({ id: "kurulu", status: "verified" });
  expect(await removeMfa()).toBeNull();
  expect(mockMfa.unenroll).toHaveBeenCalledWith({ factorId: "kurulu" });
  expect(mockRefresh).toHaveBeenCalled();
});

it("kodsuz oturumda şifre değiştirme hatası anlaşılır", () => {
  expect(authErrorTr("AAL2 session is required to update email or password when MFA is enabled.")).toBe(
    t("authErrors.needCode"),
  );
});

it("QR resmindeki # adresi yarıda kesmez", () => {
  const url = qrImage('data:image/svg+xml;utf-8,<svg fill="#fff"/>');
  expect(url).not.toContain("#");
  expect(decodeURIComponent(url)).toContain('<svg fill="#fff"/>');
});
