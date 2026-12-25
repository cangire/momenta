import { signOutOtherDevices } from "@/lib/sessions";

const mockSignOut = jest.fn();
jest.mock("@/lib/supabase", () => ({
  supabase: {
    auth: {
      signOut: (o: unknown) => mockSignOut(o),
      getSession: () => Promise.resolve({ data: { session: { user: { id: "me" } } } }),
    },
  },
}));

beforeEach(() => mockSignOut.mockReset());

it("şifre değişince yalnızca diğer cihazların oturumu kapanır", async () => {
  // Oturum bu cihazda açık kalır; bildirim kaydı adımı jest'te dinamik import yüzünden çalışmaz (çağıran yutar).
  mockSignOut.mockResolvedValue({ error: null });
  await signOutOtherDevices().catch(() => {});
  expect(mockSignOut).toHaveBeenCalledWith({ scope: "others" });
});

it("kapatılamazsa hata fırlatmaz (şifre zaten değişti)", async () => {
  mockSignOut.mockResolvedValue({ error: { message: "Network request failed" } });
  await expect(signOutOtherDevices()).resolves.toBeUndefined();
});
