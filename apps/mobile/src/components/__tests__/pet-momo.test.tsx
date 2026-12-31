import { act, fireEvent, render, screen } from "@testing-library/react-native";

import { PetMomo } from "@/components/pet-momo";
import { t } from "@/lib/i18n";
import { nextPet, PETS, resetPets } from "@/lib/momo-pets";
import { useReducedMotion } from "@/lib/reduced-motion";

jest.mock("@/lib/reduced-motion", () => ({ useReducedMotion: jest.fn(() => false) }));
jest.mock("@expo/vector-icons/Ionicons", () => () => null);
jest.mock("@/lib/haptics", () => ({ tap: jest.fn() }));

const hidden = { includeHiddenElements: true };
const pet = () => fireEvent.press(screen.getByLabelText(t("momo.pet")));

beforeEach(() => {
  resetPets();
  jest.useFakeTimers();
  jest.mocked(useReducedMotion).mockReturnValue(false);
});
afterEach(() => jest.useRealTimers());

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
  const seen = Array.from({ length: PETS.length * 2 }, nextPet);
  expect(seen.every((p, i) => !i || p !== seen[i - 1])).toBe(true);
  expect(new Set(PETS.map((p) => p.line)).size).toBe(PETS.length);
  for (const p of PETS)
    for (const track of [p.lean, p.x, p.y, p.squash]) {
      if (!track) continue;
      const [at, value] = track;
      const rest = track === p.squash ? 1 : 0;
      expect(value).toHaveLength(at.length);
      expect([at[0], at[at.length - 1], value[0], value[value.length - 1]]).toEqual([0, 1, rest, rest]);
      expect(at.every((x, i) => !i || x > at[i - 1])).toBe(true);
    }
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
