import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Text } from "react-native";

import { LibraryControls } from "@/components/library-controls";
import { t } from "@/lib/i18n";
import { libraryStatusLabel, ownedPlatformLabels } from "@/lib/labels";
import { getAiring, getLibraryEntry, removeLibraryEntry, saveLibraryEntry } from "@/lib/library";
import { createSupabaseMock } from "@/test-utils/supabase-mock";

jest.mock("@/components/date-field", () => ({ DateField: () => null }));

const mockDb = createSupabaseMock();
jest.mock("@/lib/supabase", () => ({
  get supabase() {
    return mockDb.supabase;
  },
}));
jest.mock("@/lib/library", () => ({
  getLibraryEntry: jest.fn(),
  getAiring: jest.fn(() => Promise.resolve(false)),
  saveLibraryEntry: jest.fn(() => Promise.resolve()),
  removeLibraryEntry: jest.fn(() => Promise.resolve()),
}));
jest.mock("@/lib/haptics", () => ({ tap: jest.fn() }));
jest.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ session: { user: { id: "me" } } }) }));
// Puan seçici: 8 puan düğmesi.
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
      { quiet: true },
    ),
  );
});

it("bitirince yorum istenmez; yorum yazmak kullanıcıya kalır", async () => {
  await render(<LibraryControls mediaId="m1" type="movie" />);
  await loaded();
  await press(label("movie", "completed"));
  await waitFor(() => expect(saveLibraryEntry).toHaveBeenCalled());
  expect(mockDb.count("from:reviews")).toBe(0);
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
    // Durum değişmedi: kedi söz söylemesin.
    expect(saveLibraryEntry).toHaveBeenLastCalledWith("me", "m1", expect.objectContaining({ ownedPlatform: "steam" }), {
      quiet: true,
    }),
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
  it("izlenen dizide içeriğin platformları çıkar; seçince tek satıra iner, “Değiştir” ile kaldırılır", async () => {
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
      { quiet: true },
    );
    expect(screen.getByText(t("libraryControls.watchingOn", { provider: "Netflix" }))).toBeTruthy();
    expect(screen.queryByText("Prime Video")).toBeNull();
    await press(t("libraryControls.changeWatch"));
    expect(screen.getByText("Prime Video")).toBeTruthy();
    await press("Netflix");
    expect(saveLibraryEntry).toHaveBeenLastCalledWith("me", "m1", expect.objectContaining({ watchProvider: null }), {
      quiet: true,
    });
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

it("yayını süren podcastte Dinledim yerine Bıraktım; bitmişinde Dinledim", async () => {
  jest.mocked(getAiring).mockResolvedValueOnce(true);
  const { unmount } = await render(<LibraryControls mediaId="m1" type="podcast" />);
  expect(await screen.findByText(t("libraryControls.dropped"))).toBeTruthy();
  expect(screen.queryByText(label("podcast", "completed"))).toBeNull();
  await unmount();
  await render(<LibraryControls mediaId="m1" type="podcast" />);
  expect(await screen.findByText(label("podcast", "completed"))).toBeTruthy();
});

it.each([
  ["movie", "watch"],
  ["book", "read"],
  ["podcast", "listen"],
  ["music", "listen"],
  ["game", "play"],
] as const)("%s bitince yeşil kutu çıkar, geri alınca kalkar", async (type, verb) => {
  await render(<LibraryControls mediaId="m1" type={type} />);
  await loaded();
  expect(screen.queryByTestId("finished-banner")).toBeNull();
  await press(label(type, "completed"));
  expect(await screen.findByText(t(`libraryControls.done.${verb}`))).toBeTruthy();
  await press(`✓ ${label(type, "completed")}`);
  await waitFor(() => expect(screen.queryByTestId("finished-banner")).toBeNull());
});

it("dizide kutu ilerleme kartında: burada ikinci kez çıkmaz", async () => {
  jest.mocked(getLibraryEntry).mockResolvedValue(entry({ status: "completed" }) as never);
  await render(<LibraryControls mediaId="m1" type="tv" />);
  expect(await screen.findByText(`✓ ${label("tv", "completed")}`)).toBeTruthy();
  expect(screen.queryByTestId("finished-banner")).toBeNull();
});

describe("sıra: önce en sık yapılan iş", () => {
  const order = (...ids: string[]) => {
    const tree = JSON.stringify(screen.toJSON());
    const at = ids.map((s) => tree.indexOf(s));
    expect(at.every((n) => n >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  };
  const show = async (status: "in_progress" | "completed") => {
    jest.mocked(getLibraryEntry).mockResolvedValue(entry({ status }) as never);
    await render(<LibraryControls mediaId="m1" type="tv" progress={<Text>ilerleme kartı</Text>} />);
    await screen.findByText(`✓ ${label("tv", status)}`);
  };

  it("izlerken ilerleme kartı durum düğmelerinin hemen altında, puan ondan sonra", async () => {
    await show("in_progress");
    order(label("tv", "planned"), "ilerleme kartı", t("libraryControls.yourRating"), "watch-provider");
  });

  it("bitince puan ilerleme kartının da üstünde", async () => {
    await show("completed");
    order(label("tv", "planned"), t("libraryControls.yourRating"), "ilerleme kartı", "watch-provider");
  });
});
