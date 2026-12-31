import { resolveMode } from "@/lib/theme";

const mockStore = { value: null as string | null, fail: false };
const mockScheme = { value: "dark" as string | null };
const mockSetScheme = jest.fn();
const mockReload = jest.fn();

function load() {
  let mod!: typeof import("@/lib/theme");
  jest.isolateModules(() => {
    jest.doMock("expo-secure-store", () => ({
      getItem: () => {
        if (mockStore.fail) throw new Error("kilitli");
        return mockStore.value;
      },
      setItem: (_k: string, v: string) => {
        mockStore.value = v;
      },
    }));
    jest.doMock("react-native", () => ({
      Platform: { OS: "ios" },
      Appearance: { getColorScheme: () => mockScheme.value, setColorScheme: mockSetScheme },
      DevSettings: { reload: mockReload },
    }));
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    mod = require("@/lib/theme");
  });
  return mod;
}

beforeEach(() => {
  mockStore.value = null;
  mockStore.fail = false;
  mockScheme.value = "dark";
  jest.clearAllMocks();
});

it("seçim cihazın görünümünden önce gelir; bilinmiyorsa gece", () => {
  expect(resolveMode("night", "light")).toBe("night");
  expect(resolveMode("day", "dark")).toBe("day");
  expect(resolveMode("system", "light")).toBe("day");
  expect(resolveMode("system", "dark")).toBe("night");
  expect(resolveMode("system", null)).toBe("night");
});

it("kayıt yoksa ya da depo okunamıyorsa cihaza uyar", () => {
  mockScheme.value = "light";
  expect(load().themeMode).toBe("day");
  mockStore.value = "night";
  expect(load().themeMode).toBe("night");
  mockStore.fail = true;
  expect(load().themeMode).toBe("day");
});

it("seçim saklanır, verilen görünüm kaldırılır ve uygulama yeniden yüklenir", async () => {
  const theme = load();
  await theme.setThemePref("system");
  expect(mockReload).not.toHaveBeenCalled();
  await theme.setThemePref("day");
  expect(mockStore.value).toBe("day");
  expect(mockSetScheme).toHaveBeenCalledWith("unspecified");
  expect(mockReload).toHaveBeenCalledTimes(1);
});
