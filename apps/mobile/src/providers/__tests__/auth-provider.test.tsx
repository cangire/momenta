import AsyncStorage from "@react-native-async-storage/async-storage";
import { render, screen, waitFor } from "@testing-library/react-native";
import { Text } from "react-native";

import { AuthProvider, useAuth, type Profile } from "@/providers/auth-provider";

jest.mock("@/lib/hidden-cache", () => ({ setHiddenCache: jest.fn() }));

// Sunucudaki profil isteği: testte elle çözülür / hata verdirilir.
type ProfileReply = (r: { data: unknown; error: unknown }) => void;
let mockProfileReply: ProfileReply | null = null;
jest.mock("@/lib/supabase", () => {
  const chain = (table: string) => {
    const q: Record<string, unknown> = {};
    q.select = () => q;
    q.eq = () => q;
    q.maybeSingle = () =>
      table === "profiles"
        ? new Promise((res) => (mockProfileReply = res))
        : Promise.resolve({ data: { band: "13+" }, error: null });
    return q;
  };
  return {
    supabase: {
      from: chain,
      rpc: () => Promise.resolve({ data: [{ country: "TR", hidden_types: [] }], error: null }),
      auth: {
        onAuthStateChange: (cb: (e: string, s: unknown) => void) => {
          setTimeout(() => cb("INITIAL_SESSION", { user: { id: "u1" }, refresh_token: null }), 0);
          return { data: { subscription: { unsubscribe: () => {} } } };
        },
      },
    },
  };
});

const cached: Profile = {
  id: "u1",
  username: "can",
  display_name: "Can",
  avatar_url: null,
  country: "TR",
  is_supporter: false,
  hidden_types: [],
  age_band: "13+",
};

function Probe() {
  const { loading, profile } = useAuth();
  return <Text>{loading ? "loading" : (profile?.username ?? "none")}</Text>;
}

beforeEach(async () => {
  mockProfileReply = null;
  await AsyncStorage.clear();
});

/** İstek başlamadan cevap verilirse boşa gider (yoğun makinede sabit süre yetmiyordu). */
async function replyProfile(r: Parameters<ProfileReply>[0]) {
  await waitFor(() => expect(mockProfileReply).not.toBeNull());
  mockProfileReply!(r);
}

it("cihazdaki profille sunucuyu beklemeden açılır", async () => {
  await AsyncStorage.setItem("momenta.profile.v1", JSON.stringify(cached));
  await render(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  );
  // Profil isteği henüz cevaplanmadı ama uygulama açıldı.
  await waitFor(() => expect(screen.getByText("can")).toBeTruthy());
});

it("ağ hatasında önbellekteki profil kalır (profil oluşturma ekranına düşmez)", async () => {
  await AsyncStorage.setItem("momenta.profile.v1", JSON.stringify(cached));
  await render(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  );
  await waitFor(() => expect(screen.getByText("can")).toBeTruthy());
  await replyProfile({ data: null, error: { message: "Network request failed" } });
  await new Promise((r) => setTimeout(r, 10));
  expect(screen.getByText("can")).toBeTruthy();
});

it("önbellek yoksa sunucuyu bekler, gelen profili saklar", async () => {
  await render(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  );
  await waitFor(() => expect(mockProfileReply).not.toBeNull());
  expect(screen.getByText("loading")).toBeTruthy();
  await replyProfile({ data: { ...cached, username: "yeni" }, error: null });
  await waitFor(() => expect(screen.getByText("yeni")).toBeTruthy());
  expect(JSON.parse((await AsyncStorage.getItem("momenta.profile.v1")) ?? "{}").username).toBe("yeni");
});
