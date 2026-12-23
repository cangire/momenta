import AsyncStorage from "@react-native-async-storage/async-storage";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Alert } from "react-native";

import CostsScreen from "@/app/(tabs)/costs";
import Explore from "@/app/(tabs)/index";
import GuideScreen from "@/app/guide/[id]";
import GuidesScreen from "@/app/guides";
import PlanScreen from "@/app/(tabs)/plan";
import TripScreen from "@/app/(tabs)/trip";
import { cityById } from "@/data/cities";
import { cityMatches } from "@/lib/search";
import { saveTrips } from "@/lib/storage";
import { StoreProvider } from "@/lib/store";
import { tripFromCity } from "@/lib/trips";

const mockNavigate = jest.fn();
let mockParams: Record<string, string> = {};
jest.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  useLocalSearchParams: () => mockParams,
  router: { navigate: (...a: unknown[]) => mockNavigate(...a), push: jest.fn(), replace: jest.fn() },
}));

const roma = cityById("roma")!;
const open = async (el: React.ReactElement) => render(<StoreProvider>{el}</StoreProvider>);
const stored = async () => JSON.parse((await AsyncStorage.getItem("gezi:v1")) ?? "null");

beforeEach(async () => {
  await AsyncStorage.clear();
  mockNavigate.mockClear();
  // İnternet yok: uygulamayla gelen kur kullanılır.
  globalThis.fetch = jest.fn().mockRejectedValue(new Error("ağ yok"));
});

it("Keşfet: Türkçe harfe takılmadan arar", async () => {
  expect(cityMatches(cityById("istanbul")!, "ISTANBUL")).toBe(true);
  expect(cityMatches(cityById("istanbul")!, "roma")).toBe(false);
  await open(<Explore />);
  await fireEvent.changeText(await screen.findByLabelText("Şehir, ülke ya da yer ara"), "izmir");
  expect(screen.getByText("İzmir")).toBeTruthy();
  expect(screen.queryByText("Roma")).toBeNull();
  await fireEvent.changeText(screen.getByLabelText("Şehir, ülke ya da yer ara"), "zzz");
  expect(screen.getByText("Bu aramada hazır rehber yok")).toBeTruthy();
});

it("Planla: öneri rehbere alınır ve telefona yazılır", async () => {
  await open(<PlanScreen />);
  await fireEvent.press(await screen.findByText("Plan öner"));
  expect(screen.getByText("Bütçene uyanlar")).toBeTruthy();
  await fireEvent.press(screen.getAllByText("Bu planı rehberime al")[0]);
  expect(mockNavigate).toHaveBeenCalledWith("/trip");
  await waitFor(async () => expect((await stored()).trips).toHaveLength(1));
});

it("Planla: geçersiz bütçeyle öneri istenemez, küçük bütçe açıkça söylenir", async () => {
  await open(<PlanScreen />);
  const budget = await screen.findByLabelText("Toplam bütçe (₺, herkes için)");
  await fireEvent.changeText(budget, "abc");
  await fireEvent.press(screen.getByText("Plan öner"));
  expect(screen.queryByText("Bütçene uyanlar")).toBeNull();
  await fireEvent.changeText(budget, "1.000");
  await fireEvent.press(screen.getByText("Plan öner"));
  expect(screen.getByText("Bu bütçeye sığan şehir çıkmadı")).toBeTruthy();
});

it("Masraf: başka para birimiyle girilen tutar o günkü kurla saklanır", async () => {
  const trip = tripFromCity(roma, 3, 2, 1);
  await saveTrips({ trips: [trip], currentId: trip.id });
  await open(<CostsScreen />);
  await fireEvent.press(await screen.findByText("Masraf ekle"));
  await fireEvent.changeText(screen.getByLabelText("Tutar"), "549,524");
  await fireEvent.press(screen.getByText("TRY ₺"));
  await fireEvent.press(screen.getByText("Kaydet"));
  await waitFor(async () => {
    const [e] = (await stored()).trips[0].expenses;
    expect(e).toMatchObject({ amount: 549.524, currency: "TRY", kind: "food" });
    expect(e.amount * e.rate).toBeCloseTo(10);
  });
});

it("Rehberim: durak silme onay ister", async () => {
  const trip = tripFromCity(roma, 2, 2, 1);
  await saveTrips({ trips: [trip], currentId: trip.id });
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  await open(<TripScreen />);
  await fireEvent.press(await screen.findByText(trip.days[0][0].name));
  await fireEvent.press(screen.getByText("Sil"));
  expect(alert).toHaveBeenCalledTimes(1);
  expect(screen.getByText(trip.days[0][0].name)).toBeTruthy();
});

it("Rehberler: Paris fiyat aralığı ve süzgeç; ayrıntıdan kopyalanır", async () => {
  mockParams = { city: "paris" };
  await open(<GuidesScreen />);
  expect(await screen.findByText("Paris rehberleri")).toBeTruthy();
  expect(screen.getByText("5 örnek gezgin kişi başı bu aralıkta harcadı")).toBeTruthy();
  expect(screen.getByText("Eyfel manzaralı otel")).toBeTruthy();
  await fireEvent.press(screen.getByText("20.000 ₺ altı"));
  expect(screen.queryByText("Eyfel manzaralı otel")).toBeNull();
  await screen.unmount();

  mockParams = { id: "gezgin-paris-rahatgezgin" };
  await open(<GuideScreen />);
  expect(await screen.findByText("Kişi başı neye harcadı?")).toBeTruthy();
  await fireEvent.press(screen.getByText("Kendi rehberim yap"));
  await waitFor(async () => expect((await stored()).trips[0].name).toBe("Eyfel manzaralı otel"));
});
