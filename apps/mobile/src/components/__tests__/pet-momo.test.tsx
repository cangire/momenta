import { act, fireEvent, render, screen } from "@testing-library/react-native";

import { PetMomo } from "@/components/pet-momo";
import { t } from "@/lib/i18n";
import { useReducedMotion } from "@/lib/reduced-motion";

jest.mock("@/lib/reduced-motion", () => ({ useReducedMotion: jest.fn(() => false) }));
jest.mock("@expo/vector-icons/Ionicons", () => () => null);
jest.mock("@/lib/haptics", () => ({ tap: jest.fn() }));

const hidden = { includeHiddenElements: true };
const pet = () => fireEvent.press(screen.getByLabelText(t("momo.pet")));

beforeEach(() => {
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
  expect(screen.getByText(t("momo.pet2"))).toBeTruthy();
  // Süre son dokunuştan sayılır.
  await act(async () => jest.advanceTimersByTime(2000));
  expect(screen.getByText(t("momo.pet2"))).toBeTruthy();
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
