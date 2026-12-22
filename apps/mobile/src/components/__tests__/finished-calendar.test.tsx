import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { router } from "expo-router";

import { FinishedCalendar } from "@/components/finished-calendar";
import { finishedInMonth } from "@/lib/finished";
import { localDayOf } from "@/lib/month-grid";

jest.mock("expo-router", () => ({
  Link: ({ children }: { children: unknown }) => children,
  router: { push: jest.fn() },
}));
jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("@/lib/report-error", () => ({ logError: jest.fn() }));
jest.mock("@/lib/finished", () => ({ ...jest.requireActual("@/lib/finished"), finishedInMonth: jest.fn() }));

const load = finishedInMonth as jest.Mock;
const item = (id: string) => ({ id, type: "movie", title: `Film ${id}`, posterUrl: null, day: localDayOf(new Date()) });
beforeEach(() => jest.clearAllMocks());

it("tek içerikli güne dokununca sayfasını açar", async () => {
  load.mockResolvedValue([item("a")]);
  await render(<FinishedCalendar userId="u1" />);
  await waitFor(() => expect(screen.getByText("1 şey bitirdin")).toBeTruthy());
  await fireEvent.press(screen.getByLabelText(/Film a/));
  expect(router.push).toHaveBeenCalledWith({ pathname: "/media/[id]", params: { id: "a" } });
});

it("birden çok içerikli günü altında listeler; ileri ay kapalı, geri ay yüklenir", async () => {
  load.mockResolvedValue([item("a"), item("b")]);
  await render(<FinishedCalendar userId="u1" />);
  await waitFor(() => expect(screen.getByText("+1")).toBeTruthy());
  await fireEvent.press(screen.getByLabelText(/Film a, Film b/));
  expect(screen.getAllByText("Film b").length).toBeGreaterThan(0);
  expect(router.push).not.toHaveBeenCalled();
  expect(screen.getByLabelText("Sonraki").props.accessibilityState.disabled).toBe(true);
  load.mockResolvedValue([]);
  await fireEvent.press(screen.getByLabelText("Önceki"));
  await waitFor(() => expect(screen.getByText("Bu ay bitirdiğin bir şey yok.")).toBeTruthy());
  expect(load).toHaveBeenCalledTimes(2);
});
