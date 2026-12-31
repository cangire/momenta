import { act, fireEvent, render, screen } from "@testing-library/react-native";

import { GuideDemo, STEP_MS } from "@/components/guide-demo";
import { t } from "@/lib/i18n";

let mockReduced = false;
jest.mock("@/lib/reduced-motion", () => ({ useReducedMotion: () => mockReduced }));

const steps = [
  { caption: "Bir", items: [{ kind: "button" as const, label: "Dokun", tap: true }] },
  { caption: "İki", items: [{ kind: "note" as const, title: "Oldu" }] },
];
beforeEach(() => {
  mockReduced = false;
  jest.useFakeTimers();
});
afterEach(() => jest.useRealTimers());
const wait = () => act(async () => void jest.advanceTimersByTime(STEP_MS + 50));

it("kendiliğinden ilerler, başa döner; durdurulunca bekler", async () => {
  await render(<GuideDemo steps={steps} />);
  expect(screen.getByText("Bir")).toBeTruthy();
  await wait();
  expect(screen.getByText("İki")).toBeTruthy();
  await wait();
  expect(screen.getByText("Bir")).toBeTruthy();
  await fireEvent.press(screen.getByLabelText(t("guideDemo.pause")));
  await wait();
  expect(screen.getByText("Bir")).toBeTruthy();
});

it("Hareketi Azalt açıksa oynamaz; dokununca sonraki adım gelir", async () => {
  mockReduced = true;
  await render(<GuideDemo steps={steps} />);
  await wait();
  expect(screen.getByText("Bir")).toBeTruthy();
  await fireEvent.press(screen.getByLabelText("1. Bir. 2. İki"));
  expect(screen.getByText("İki")).toBeTruthy();
});
