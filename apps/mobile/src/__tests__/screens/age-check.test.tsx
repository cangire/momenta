import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Alert } from "react-native";

import AgeCheckScreen from "@/app/age-check";
import { requestSystemAge, saveAgeBand, systemAgeAvailable } from "@/lib/age";
import { t } from "@/lib/i18n";
import { deleteAccount } from "@/lib/profile";

jest.mock("react-native-safe-area-context", () => ({
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  SafeAreaView: require("react-native").View,
}));
jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("@/lib/age", () => ({
  ...jest.requireActual("@/lib/age"),
  systemAgeAvailable: jest.fn(() => false),
  requestSystemAge: jest.fn(),
  saveAgeBand: jest.fn(() => Promise.resolve("13+")),
}));
jest.mock("@/lib/profile", () => ({ deleteAccount: jest.fn(() => Promise.resolve()) }));

const mockUseAuth = {
  profile: null as { age_band: string | null } | null,
  refreshProfile: jest.fn(() => Promise.resolve()),
  signOut: jest.fn(() => Promise.resolve()),
};
jest.mock("@/providers/auth-provider", () => ({ useAuth: () => mockUseAuth }));

beforeEach(() => {
  jest.clearAllMocks();
  mockUseAuth.profile = null;
  jest.mocked(systemAgeAvailable).mockReturnValue(false);
});

const typeYear = (y: string) => fireEvent.changeText(screen.getByPlaceholderText(t("ageCheck.yearPlaceholder")), y);
const press = (title: string) => fireEvent.press(screen.getByText(title));

describe("doğum yılı", () => {
  it.each(["1899", String(new Date().getFullYear() + 1), "12"])("geçersiz yıl (%s) kaydedilmez", async (y) => {
    await render(<AgeCheckScreen />);
    await typeYear(y);
    await press(t("common.continue"));
    await waitFor(() => expect(screen.getByText(t("ageCheck.badYear"))).toBeTruthy());
    expect(saveAgeBand).not.toHaveBeenCalled();
  });

  it("rakam dışı karakterler atılır", async () => {
    await render(<AgeCheckScreen />);
    await typeYear("19a9-0");
    expect(screen.getByDisplayValue("1990")).toBeTruthy();
  });

  it("yetişkin 13+ olarak kendi beyanıyla kaydedilir, profil yenilenir", async () => {
    await render(<AgeCheckScreen />);
    await typeYear("1990");
    await press(t("common.continue"));
    await waitFor(() => expect(mockUseAuth.refreshProfile).toHaveBeenCalled());
    expect(saveAgeBand).toHaveBeenCalledWith("13+", "self");
  });

  it("13 yaş altı under13 olarak kaydedilir", async () => {
    await render(<AgeCheckScreen />);
    await typeYear(String(new Date().getFullYear() - 10));
    await press(t("common.continue"));
    await waitFor(() => expect(saveAgeBand).toHaveBeenCalledWith("under13", "self"));
  });
});

describe("sistem yaş sinyali", () => {
  beforeEach(() => jest.mocked(systemAgeAvailable).mockReturnValue(true));

  it("sistemden gelen bant kaynağıyla kaydedilir", async () => {
    jest.mocked(requestSystemAge).mockResolvedValue({ band: "13+", source: "apple" });
    await render(<AgeCheckScreen />);
    await press(t("ageCheck.verify"));
    await waitFor(() => expect(saveAgeBand).toHaveBeenCalledWith("13+", "apple"));
  });

  it("paylaşılmazsa doğum yılı sorulur", async () => {
    jest.mocked(requestSystemAge).mockResolvedValue(null);
    await render(<AgeCheckScreen />);
    await press(t("ageCheck.verify"));
    await waitFor(() => expect(screen.getByPlaceholderText(t("ageCheck.yearPlaceholder"))).toBeTruthy());
    expect(saveAgeBand).not.toHaveBeenCalled();
  });

  it("kayıt başarısızsa hata gösterilir", async () => {
    jest.mocked(requestSystemAge).mockResolvedValue({ band: "13+", source: "google" });
    jest.mocked(saveAgeBand).mockRejectedValueOnce(new Error("ağ"));
    await render(<AgeCheckScreen />);
    await press(t("ageCheck.verify"));
    await waitFor(() => expect(screen.getByText(t("ageCheck.failed"))).toBeTruthy());
  });
});

describe("13 yaş altı hesap", () => {
  beforeEach(() => {
    mockUseAuth.profile = { age_band: "under13" };
  });

  it("uygulama kapalı: yalnızca çıkış ve hesabı silme", async () => {
    await render(<AgeCheckScreen />);
    expect(screen.getByText(t("ageCheck.blockedTitle"))).toBeTruthy();
    expect(screen.queryByPlaceholderText(t("ageCheck.yearPlaceholder"))).toBeNull();
    expect(screen.queryByText(t("ageCheck.verify"))).toBeNull();
  });

  it("hesap silme onaydan sonra yapılır ve oturum kapanır", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    await render(<AgeCheckScreen />);
    await press(t("ageCheck.delete"));
    expect(deleteAccount).not.toHaveBeenCalled();
    const buttons = alert.mock.calls[0][2]!;
    buttons.find((b) => b.style === "destructive")!.onPress!();
    await waitFor(() => expect(mockUseAuth.signOut).toHaveBeenCalled());
    expect(deleteAccount).toHaveBeenCalled();
  });
});
