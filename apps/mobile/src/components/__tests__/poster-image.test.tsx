import { act, render, screen } from "@testing-library/react-native";

import { PosterImage } from "@/components/poster-image";

const mockStarted = jest.fn();
const mockLoaded = jest.fn();
const mockFailed = jest.fn();
jest.mock("@/lib/image-perf", () => ({
  imageLoadStarted: (...a: unknown[]) => mockStarted(...a),
  imageLoaded: (...a: unknown[]) => mockLoaded(...a),
  imageFailed: (...a: unknown[]) => mockFailed(...a),
}));

type Props = Record<string, (...a: unknown[]) => void> & { source: string };
let mockProps: Props[] = [];
jest.mock("expo-image", () => ({
  Image: (p: Props) => {
    mockProps.push(p);
    return null;
  },
}));
beforeEach(() => {
  mockProps = [];
  jest.clearAllMocks();
});
const last = () => mockProps[mockProps.length - 1];

const URL = "https://image.tmdb.org/t/p/w342/a.jpg";

it("yükleme süresini ölçer ve çağıranın işleyicilerini de çalıştırır", async () => {
  const onLoad = jest.fn();
  await render(<PosterImage source={URL} onLoad={onLoad} />);
  last().onLoadStart();
  last().onLoad({ cacheType: "none" });
  expect(mockStarted).toHaveBeenCalledWith(URL);
  expect(mockLoaded).toHaveBeenCalledWith(URL, "none");
  expect(onLoad).toHaveBeenCalled();
});

it("yüklenemeyen görseli bildirir ve yedek kapağa geçer", async () => {
  await render(<PosterImage source={URL} title="Gibi" type="tv" />);
  await act(async () => last().onError({ error: "x" }));
  expect(mockFailed).toHaveBeenCalledWith(URL);
  expect(await screen.findByText("Gibi")).toBeTruthy();
});

const STEAM = "https://shared.steamstatic.com/store_item_assets/steam/apps/462960/library_600x900.jpg";
const STEAM_HEADER = "https://shared.steamstatic.com/store_item_assets/steam/apps/462960/header.jpg";

it("Steam dikey kapağı yoksa yatay görsele geçer ve bildirmez", async () => {
  await render(<PosterImage source={STEAM} title="Caveman World" type="game" />);
  await act(async () => last().onError({ error: "404" }));
  expect(mockFailed).not.toHaveBeenCalled();
  expect(mockProps.some((p) => p.source === STEAM_HEADER)).toBe(true);
});

it("Steam yatay görseli de yüklenemezse bildirir ve başlıklı kapağa geçer", async () => {
  await render(<PosterImage source={STEAM} title="Silinmiş Oyun" type="game" />);
  await act(async () => last().onError({ error: "404" }));
  const header = mockProps.find((p) => p.source === STEAM_HEADER)!;
  await act(async () => header.onError({ error: "404" }));
  expect(mockFailed).toHaveBeenCalledTimes(1);
  expect(mockFailed).toHaveBeenCalledWith(STEAM_HEADER);
  expect(await screen.findByText("Silinmiş Oyun")).toBeTruthy();
});

const OL = "https://covers.openlibrary.org/b/id/12243358-L.jpg";

it("yavaş gelen kitap kapağı beklenirken kitabın adı görünür, kapak gelince kalkar", async () => {
  await render(<PosterImage source={OL} title="Suç ve Ceza" type="book" />);
  expect(screen.getByText("Suç ve Ceza")).toBeTruthy();
  await act(async () => last().onLoad({ cacheType: "none" }));
  expect(screen.queryByText("Suç ve Ceza")).toBeNull();
  expect(mockLoaded).toHaveBeenCalledWith(OL, "none");
});

it("kitap kapağı hiç gelmezse adı kalır; başka kaynaklarda beklerken ad yazılmaz", async () => {
  const view = await render(<PosterImage source={OL} title="Suç ve Ceza" type="book" />);
  await act(async () => last().onError({ error: "x" }));
  expect(screen.getByText("Suç ve Ceza")).toBeTruthy();
  await view.rerender(<PosterImage source={URL} title="Gibi" type="tv" />);
  expect(screen.queryByText("Gibi")).toBeNull();
});
