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
