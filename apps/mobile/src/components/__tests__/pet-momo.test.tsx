import { act, fireEvent, render, screen } from "@testing-library/react-native";

import { PetMomo } from "@/components/pet-momo";
import { t } from "@/lib/i18n";
import { LENGTH, MOVES } from "@/lib/momo-gesture";
import { BACK_TO_BED, CALM_MS, CROSS, nextPet, PATIENCE, PETS, resetPets, WOKEN } from "@/lib/momo-pets";
import { useReducedMotion } from "@/lib/reduced-motion";

jest.mock("@/lib/reduced-motion", () => ({ useReducedMotion: jest.fn(() => false) }));
jest.mock("@expo/vector-icons/Ionicons", () => () => null);
jest.mock("@/lib/haptics", () => ({ tap: jest.fn() }));

const hidden = { includeHiddenElements: true };
const pet = () => fireEvent.press(screen.getByLabelText(t("momo.pet")));

beforeEach(() => {
  // Karıştırma listeyi olduğu gibi bırakır, sabrı en uzun olur.
  jest.spyOn(Math, "random").mockReturnValue(0.999);
  resetPets();
  jest.useFakeTimers({ now: new Date(2027, 0, 5, 14) });
  jest.mocked(useReducedMotion).mockReturnValue(false);
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

it("dokundukça sevinir ve başka bir şey söyler; bırakınca karşılamaya döner", async () => {
  await render(<PetMomo size={112} season={null} />);
  expect(screen.getByText(t("momo.hello"))).toBeTruthy();
  await pet();
  expect(screen.getByText(t("momo.pet1"))).toBeTruthy();
  expect(screen.getByTestId("momo-happy", hidden)).toBeTruthy();
  expect(screen.getAllByTestId("momo-heart", hidden)).toHaveLength(3);
  await act(async () => jest.advanceTimersByTime(2000));
  await pet();
  expect(screen.getByText(t("momo.pet6"))).toBeTruthy();
  // Süre son dokunuştan sayılır.
  await act(async () => jest.advanceTimersByTime(2000));
  expect(screen.getByText(t("momo.pet6"))).toBeTruthy();
  await act(async () => jest.advanceTimersByTime(1000));
  expect(screen.getByText(t("momo.hello"))).toBeTruthy();
  expect(screen.getByTestId("momo-idle", hidden)).toBeTruthy();
});

it("hareket azaltıldıysa kalp uçmaz ama yine tepki verir", async () => {
  jest.mocked(useReducedMotion).mockReturnValue(true);
  await render(<PetMomo size={112} season={null} />);
  await pet();
  expect(screen.getByText(t("momo.pet1"))).toBeTruthy();
  expect(screen.queryAllByTestId("momo-heart", hidden)).toHaveLength(0);
});

it("tepkiler çeşitlidir: aynısı art arda gelmez, ekran yeniden açılınca sıra sürer", async () => {
  jest.mocked(Math.random).mockRestore();
  // Aralıklı sevilince hiç kızmaz; her turda her tepki bir kez gelir.
  const seen = Array.from({ length: PETS.length * 20 }, (_, i) => nextPet(i * CALM_MS));
  for (let i = 0; i < seen.length; i += PETS.length)
    expect(new Set(seen.slice(i, i + PETS.length))).toEqual(new Set(PETS));
  // Sıra her turda aynı değil.
  const rounds = seen.map((p, i) => `${Math.floor(i / PETS.length)}:${PETS.indexOf(p)}`);
  const orders = Array.from({ length: 20 }, (_, n) =>
    rounds
      .slice(n * 6, n * 6 + 6)
      .map((x) => x.split(":")[1])
      .join(),
  );
  expect(new Set(orders).size).toBeGreaterThan(1);
  expect(seen.every((p, i) => !i || p !== seen[i - 1])).toBe(true);
  expect(new Set(PETS.map((p) => p.line)).size).toBe(PETS.length);
  expect(new Set(PETS.map((p) => p.gesture)).size).toBe(PETS.length);
  // Altı çizili değil: gövde yerden kalkmaz, yan yatmaz.
  for (const { gesture } of [...PETS, ...CROSS]) expect(MOVES[gesture].body[1].every((d) => d === 0)).toBe(true);
  // Baş titremez: iki duruş arası en az 200 ms sürer.
  for (const { gesture } of PETS) {
    const [at] = MOVES[gesture].head;
    expect(Math.min(...at.slice(1).map((x, i) => (x - at[i]) * LENGTH[gesture]))).toBeGreaterThan(200);
  }
  jest.spyOn(Math, "random").mockReturnValue(0.999);
  resetPets();
  const view = await render(<PetMomo size={112} season={null} />);
  await pet();
  await view.unmount();
  await render(<PetMomo size={112} season={null} />);
  await pet();
  expect(screen.getByText(t(PETS[1].line))).toBeTruthy();
  expect(screen.getAllByTestId("momo-sparkles", hidden)).toHaveLength(3);
});

it("sıra patiye gelince patisini uzatır, içi görünür; mırlarken gözleri kapanır", async () => {
  await render(<PetMomo size={112} season={null} />);
  for (let i = 0; i < 3; i++) await pet();
  expect(screen.getByTestId("momo-sleep", hidden)).toBeTruthy();
  await pet();
  expect(screen.getByTestId("momo-paw", hidden)).toBeTruthy();
  expect(screen.getByTestId("momo-pad", hidden)).toBeTruthy();
  await act(async () => jest.advanceTimersByTime(3000));
  expect(screen.queryByTestId("momo-paw", hidden)).toBeNull();
});

it("sevinince iki patisini birden kaldırır, sonra ikisi de yere iner", async () => {
  await render(<PetMomo size={112} season={null} />);
  await pet();
  await pet();
  expect(["momo-cheer", "momo-cheer-other"].every((arm) => screen.queryByTestId(arm, hidden))).toBe(true);
  await act(async () => jest.advanceTimersByTime(3000));
  expect(screen.getAllByTestId("momo-leg", hidden)).toHaveLength(2);
});

it("ara vermeden zorlanınca kızar: önce surat asar, sonra pati atar ya da tıslar; rahat bırakılınca geçer", async () => {
  await render(<PetMomo size={112} season={null} />);
  for (let i = 0; i < PATIENCE.most; i++) await pet();
  expect(screen.queryByTestId("momo-cross", hidden)).toBeNull();
  await pet();
  expect(screen.getByTestId("momo-cross", hidden)).toBeTruthy();
  expect(screen.getByText(t("momo.cross1"))).toBeTruthy();
  expect(screen.getAllByTestId("momo-cloud", hidden)).toHaveLength(3);
  const seen = new Set<string>();
  for (let i = 0; i < 2; i++) {
    await pet();
    for (const g of ["swat", "hiss"]) if (screen.queryByTestId(`momo-${g}`, hidden)) seen.add(g);
  }
  expect(seen).toEqual(new Set(["swat", "hiss"]));
  // Kızgınlığı sevincinden uzun sürer.
  await act(async () => jest.advanceTimersByTime(CALM_MS - 100));
  expect(screen.getByTestId("momo-cross", hidden)).toBeTruthy();
  await act(async () => jest.advanceTimersByTime(200));
  expect(screen.getByText(t("momo.hello"))).toBeTruthy();
  await pet();
  expect(screen.queryByTestId("momo-cross", hidden)).toBeNull();
});

it("ne zaman bıkacağı her seferinde değişir ama hep aralığın içindedir", () => {
  jest.mocked(Math.random).mockRestore();
  const counts = Array.from({ length: 60 }, (_, n) => {
    let i = 0;
    while (nextPet(n * 1e6 + i * 100).mood !== "cross") i++;
    return i;
  });
  expect(Math.min(...counts)).toBeGreaterThanOrEqual(PATIENCE.least);
  expect(Math.max(...counts)).toBeLessThanOrEqual(PATIENCE.most);
  expect(new Set(counts).size).toBeGreaterThan(1);
});

it("gece uyur: sevilince uyanıp söylenir, rahat bırakılınca esneyip geri yatar", async () => {
  jest.setSystemTime(new Date(2027, 0, 5, 2));
  await render(<PetMomo size={112} season={null} />);
  expect(screen.getByText(t("momo.asleep"))).toBeTruthy();
  expect(screen.getByTestId("momo-sleep", hidden)).toBeTruthy();
  // Yatarken yatan gövde görünür; uyanınca oturur.
  const lies = () => screen.queryByTestId("momo-snores", hidden) !== null;
  expect(lies()).toBe(true);
  // Sevdikçe sevinmez, her seferinde söylenir.
  for (let i = 0; i < 2; i++) {
    await pet();
    expect(screen.getByTestId("momo-cross", hidden)).toBeTruthy();
    expect(lies()).toBe(false);
    expect(WOKEN.filter((w) => screen.queryByText(t(w.line)))).toHaveLength(1);
  }
  await act(async () => jest.advanceTimersByTime(CALM_MS));
  expect(screen.getByText(t(BACK_TO_BED.line))).toBeTruthy();
  expect(screen.getByTestId("momo-yawn", hidden)).toBeTruthy();
  await act(async () => jest.advanceTimersByTime(LENGTH.yawn));
  expect(screen.getByText(t("momo.asleep"))).toBeTruthy();
  expect(screen.getByTestId("momo-sleep", hidden)).toBeTruthy();
  expect(lies()).toBe(true);
});
