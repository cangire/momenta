import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { LibraryControls } from "@/components/library-controls";
import { t } from "@/lib/i18n";
import { libraryStatusLabel, ownedPlatformLabels } from "@/lib/labels";
import { getLibraryEntry, removeLibraryEntry, saveLibraryEntry } from "@/lib/library";
import { createSupabaseMock } from "@/test-utils/supabase-mock";

const mockDb = createSupabaseMock();
jest.mock("@/lib/supabase", () => ({
  get supabase() {
    return mockDb.supabase;
  },
}));
jest.mock("@/lib/library", () => ({
  getLibraryEntry: jest.fn(),
  saveLibraryEntry: jest.fn(() => Promise.resolve()),
  removeLibraryEntry: jest.fn(() => Promise.resolve()),
}));
jest.mock("@/lib/haptics", () => ({ tap: jest.fn() }));
jest.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ session: { user: { id: "me" } } }) }));
// Puan seçici: 8 puan düğmesi; "Nasıldı?" penceresi: açıkken metin.
jest.mock("@/components/rating-picker", () => ({
  RatingPicker: ({ onChange }: { onChange: (n: number) => void }) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Pressable, Text } = require("react-native");
    return (
      <Pressable onPress={() => onChange(8)}>
        <Text>puan-8</Text>
      </Pressable>
    );
  },
}));
jest.mock("@/components/quick-review-sheet", () => ({
  QuickReviewSheet: ({ visible }: { visible: boolean }) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Text } = require("react-native");
    return visible ? <Text>nasıldı-penceresi</Text> : null;
  },
}));

const entry = (p: Record<string, unknown> = {}) => ({
  status: "in_progress",
  rating: null,
  owned: false,
  ownedPlatform: null,
  ...p,
});

beforeEach(() => {
  mockDb.reset();
  jest.clearAllMocks();
  jest.mocked(getLibraryEntry).mockResolvedValue(null);
});

const label = (type: string, s: string) => libraryStatusLabel(type as never, s as never, undefined);
const press = (text: string | RegExp) => fireEvent.press(screen.getByText(text));
const loaded = () => waitFor(() => expect(getLibraryEntry).toHaveBeenCalledWith("me", "m1"));

it("listede olmayan içerik: duruma basınca kaydedilir; sırada listesinde puan yok", async () => {
  await render(<LibraryControls mediaId="m1" type="movie" />);
  await loaded();
  await press(label("movie", "planned"));
  await waitFor(() =>
    expect(saveLibraryEntry).toHaveBeenCalledWith("me", "m1", {
      status: "planned",
      rating: null,
      owned: false,
      ownedPlatform: null,
    }),
  );
  // Sırada iken puan bölümü görünmez.
  expect(screen.queryByText("puan-8")).toBeNull();
});

it("seçili duruma tekrar basmak kaydı kaldırır", async () => {
  jest.mocked(getLibraryEntry).mockResolvedValue(entry() as never);
  await render(<LibraryControls mediaId="m1" type="movie" />);
  await waitFor(() => expect(screen.getByText(new RegExp(label("movie", "in_progress")))).toBeTruthy());
  await press(new RegExp(label("movie", "in_progress")));
  await waitFor(() => expect(removeLibraryEntry).toHaveBeenCalledWith("me", "m1"));
});

it("sahip olunan içerik kaldırılmaz, sıraya döner", async () => {
  jest.mocked(getLibraryEntry).mockResolvedValue(entry({ owned: true, rating: 7 }) as never);
  await render(<LibraryControls mediaId="m1" type="game" />);
  await waitFor(() => expect(screen.getByText(`✓ ${t("libraryControls.iOwnIt")}`)).toBeTruthy());
  await press(new RegExp(label("game", "in_progress")));
  await waitFor(() =>
    expect(saveLibraryEntry).toHaveBeenCalledWith(
      "me",
      "m1",
      expect.objectContaining({ status: "planned", rating: null }),
    ),
  );
  expect(removeLibraryEntry).not.toHaveBeenCalled();
});

it("puan verilince mevcut durum korunur (sıradaysa önce duruma geçilir)", async () => {
  jest.mocked(getLibraryEntry).mockResolvedValue(entry({ status: "planned" }) as never);
  await render(<LibraryControls mediaId="m1" type="movie" />);
  await loaded();
  // Sıradayken puan bölümü yok; "izliyorum"a geçince açılır.
  expect(screen.queryByText("puan-8")).toBeNull();
  await press(label("movie", "in_progress"));
  await press("puan-8");
  await waitFor(() =>
    expect(saveLibraryEntry).toHaveBeenLastCalledWith(
      "me",
      "m1",
      expect.objectContaining({ status: "in_progress", rating: 8 }),
    ),
  );
});

it("bitirince yorumu yoksa 'Nasıldı?' sorulur; varsa sorulmaz", async () => {
  await render(<LibraryControls mediaId="m1" type="movie" title="Dune" />);
  await loaded();
  await press(label("movie", "completed"));
  await waitFor(() => expect(screen.getByText("nasıldı-penceresi")).toBeTruthy());
  expect(mockDb.call("from:reviews").args("eq")).toEqual([
    ["user_id", "me"],
    ["media_id", "m1"],
  ]);
});

it("yorum zaten varsa 'Nasıldı?' açılmaz", async () => {
  mockDb.respond("from:reviews", { data: { id: "r1" } });
  await render(<LibraryControls mediaId="m1" type="movie" title="Dune" />);
  await loaded();
  await press(label("movie", "completed"));
  await waitFor(() => expect(saveLibraryEntry).toHaveBeenCalled());
  expect(screen.queryByText("nasıldı-penceresi")).toBeNull();
});

it("kaydetme başarısızsa eski hâline döner ve hata gösterilir", async () => {
  jest.mocked(saveLibraryEntry).mockRejectedValueOnce(new Error("ağ"));
  const onChange = jest.fn();
  await render(<LibraryControls mediaId="m1" type="movie" onChange={onChange} />);
  await loaded();
  await press(label("movie", "completed"));
  await waitFor(() => expect(screen.getByText(t("libraryControls.saveFailed"))).toBeTruthy());
  // İyimser seçim geri alındı: işaret yok.
  expect(screen.queryByText(new RegExp(`✓ ${label("movie", "completed")}`))).toBeNull();
  expect(onChange).not.toHaveBeenCalled();
});

it("oyunu aldım: listede yoksa sıraya sahip olarak eklenir; platform seçilir", async () => {
  await render(<LibraryControls mediaId="m1" type="game" />);
  await loaded();
  await press(t("libraryControls.boughtGame"));
  await waitFor(() =>
    expect(saveLibraryEntry).toHaveBeenCalledWith("me", "m1", {
      status: "planned",
      rating: null,
      owned: true,
      ownedPlatform: null,
    }),
  );
  await press(ownedPlatformLabels().steam);
  await waitFor(() =>
    expect(saveLibraryEntry).toHaveBeenLastCalledWith("me", "m1", expect.objectContaining({ ownedPlatform: "steam" })),
  );
});

it("YouTube kanalında 'bitirdim' yok; film gibi türlerde sahiplik yok", async () => {
  await render(<LibraryControls mediaId="m1" type="youtube" sub="channel" />);
  await loaded();
  expect(screen.queryByText(libraryStatusLabel("youtube", "completed", "channel"))).toBeNull();
  expect(screen.getByText(libraryStatusLabel("youtube", "planned", "channel"))).toBeTruthy();
  expect(screen.queryByText(t("libraryControls.boughtGame"))).toBeNull();
});

describe("Nerede izliyorsun?", () => {
  it("izlenen dizide içeriğin platformları çıkar; seçince kaydedilir, tekrar basınca kalkar", async () => {
    jest.mocked(getLibraryEntry).mockResolvedValue(entry() as never);
    await render(<LibraryControls mediaId="m1" type="tv" watchOptions={["Netflix", "Amazon Prime Video"]} />);
    await loaded();
    expect(await screen.findByText(t("libraryControls.whereWatching"))).toBeTruthy();
    expect(screen.getByText("Prime Video")).toBeTruthy();
    expect(screen.queryByText("Exxen")).toBeNull();
    await press("Netflix");
    expect(saveLibraryEntry).toHaveBeenLastCalledWith(
      "me",
      "m1",
      expect.objectContaining({ watchProvider: "Netflix" }),
    );
    expect(screen.getByText(t("libraryControls.watchingOn", { provider: "Netflix" }))).toBeTruthy();
    await press("Netflix");
    expect(saveLibraryEntry).toHaveBeenLastCalledWith("me", "m1", expect.objectContaining({ watchProvider: null }));
  });

  it("içeriğin platformu bilinmiyorsa yaygın platformlar (Exxen, Gain…)", async () => {
    jest.mocked(getLibraryEntry).mockResolvedValue(entry({ status: "completed" }) as never);
    await render(<LibraryControls mediaId="m1" type="movie" watchOptions={[]} />);
    await loaded();
    expect(await screen.findByText("Exxen")).toBeTruthy();
    expect(screen.getByText("Gain")).toBeTruthy();
  });

  it("durum değişince seçilen platform korunur", async () => {
    jest.mocked(getLibraryEntry).mockResolvedValue(entry({ watchProvider: "Netflix" }) as never);
    await render(<LibraryControls mediaId="m1" type="tv" />);
    await loaded();
    await screen.findByText(t("libraryControls.watchingOn", { provider: "Netflix" }));
    await press(label("tv", "completed"));
    expect(saveLibraryEntry).toHaveBeenLastCalledWith(
      "me",
      "m1",
      expect.objectContaining({ status: "completed", watchProvider: "Netflix" }),
    );
  });

  it("listede değilken, istek listesinde ya da oyunda sorulmaz", async () => {
    await render(<LibraryControls mediaId="m1" type="tv" />);
    await loaded();
    expect(screen.queryByTestId("watch-provider")).toBeNull();

    jest.mocked(getLibraryEntry).mockResolvedValue(entry({ status: "planned" }) as never);
    await render(<LibraryControls mediaId="m1" type="tv" syncKey={1} />);
    await waitFor(() => expect(getLibraryEntry).toHaveBeenCalledTimes(2));
    expect(screen.queryByTestId("watch-provider")).toBeNull();

    jest.mocked(getLibraryEntry).mockResolvedValue(entry() as never);
    await render(<LibraryControls mediaId="m1" type="game" syncKey={2} />);
    await waitFor(() => expect(getLibraryEntry).toHaveBeenCalledTimes(3));
    expect(screen.queryByTestId("watch-provider")).toBeNull();
  });
});

it("sezonu süren dizide İzledim yerine Bıraktım; daha önce İzledim denmişse seçim görünür kalır", async () => {
  await render(<LibraryControls mediaId="m1" type="tv" airing />);
  await loaded();
  expect(screen.queryByText(label("tv", "completed"))).toBeNull();
  expect(screen.queryByText(t("libraryControls.markDropped"))).toBeNull();
  await press(t("libraryControls.dropped"));
  await waitFor(() =>
    expect(saveLibraryEntry).toHaveBeenCalledWith("me", "m1", expect.objectContaining({ status: "dropped" })),
  );
  await screen.unmount();
  jest.mocked(getLibraryEntry).mockResolvedValue(entry({ status: "completed" }) as never);
  await render(<LibraryControls mediaId="m1" type="tv" airing />);
  await waitFor(() => expect(screen.getByText(`✓ ${label("tv", "completed")}`)).toBeTruthy());
});
