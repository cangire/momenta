import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Alert } from "react-native";
import { router } from "expo-router";

import { PollCard } from "@/components/poll-card";
import { t } from "@/lib/i18n";
import { closePoll, getPoll, planWinner, votePoll, type Poll } from "@/lib/polls";

jest.mock("expo-router", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { useEffect } = require("react");
  return { router: { push: jest.fn() }, useFocusEffect: (cb: () => void) => useEffect(cb, [cb]) };
});
jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("@/lib/report-error", () => ({ logError: jest.fn() }));
const mockAuth = { session: { user: { id: "me" } } };
jest.mock("@/providers/auth-provider", () => ({ useAuth: () => mockAuth }));
jest.mock("@/lib/polls", () => ({
  ...jest.requireActual("@/lib/polls"),
  getPoll: jest.fn(),
  votePoll: jest.fn(() => Promise.resolve()),
  closePoll: jest.fn(() => Promise.resolve()),
  deletePoll: jest.fn(() => Promise.resolve()),
  planWinner: jest.fn(() => Promise.resolve(true)),
}));

const option = (id: string, title: string, votes: number | null, voters: string[] = []) => ({
  id,
  type: "movie" as const,
  title,
  posterUrl: "https://x/a.jpg",
  year: null,
  votes,
  voters,
});
const base: Poll = {
  id: "p1",
  postId: null,
  groupId: "g1",
  userId: "u1",
  question: "Hangisini izleyelim?",
  closesAt: new Date(Date.now() + 72 * 3_600_000).toISOString(),
  closed: false,
  mine: null,
  revealed: false,
  total: 2,
  options: [option("a", "Dune", null), option("b", "Heat", null)],
};
const voted: Poll = {
  ...base,
  mine: "a",
  revealed: true,
  options: [option("a", "Dune", 2, ["Elif", "Can"]), option("b", "Heat", 0)],
};
const load = jest.mocked(getPoll);

beforeEach(() => jest.clearAllMocks());

it("oy vermeden sonuç gizli; dokununca oy verir ve sonucu gösterir", async () => {
  load.mockResolvedValueOnce(base).mockResolvedValue(voted);
  await render(<PollCard pollId="p1" />);
  expect(await screen.findByText("Hangisini izleyelim?")).toBeTruthy();
  expect(screen.getByText(new RegExp(t("poll.namesVisible")))).toBeTruthy();
  expect(screen.queryByText(t("poll.percent", { percent: 100 }))).toBeNull();
  await fireEvent.press(screen.getByRole("radio", { name: "Dune" }));
  expect(votePoll).toHaveBeenCalledWith("p1", "a");
  expect(await screen.findByText(t("poll.percent", { percent: 100 }))).toBeTruthy();
  await fireEvent.press(screen.getByText(t("poll.whoVoted")));
  expect(screen.getByText(/Elif, Can/)).toBeTruthy();
});

it("aynı kapağa ikinci dokunuş oyu geri alır, başka kapak değiştirir", async () => {
  load.mockResolvedValue(voted);
  await render(<PollCard pollId="p1" />);
  await fireEvent.press(await screen.findByRole("radio", { name: /Dune/ }));
  await waitFor(() => expect(votePoll).toHaveBeenLastCalledWith("p1", null));
  await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
  await fireEvent.press(screen.getByRole("radio", { name: /Heat/ }));
  await waitFor(() => expect(votePoll).toHaveBeenLastCalledWith("p1", "b"));
});

it("biten ankette kazanan: etkinlik ve listeme ekle; kapak içeriği açar", async () => {
  load.mockResolvedValue({ ...voted, closed: true });
  const onPlan = jest.fn();
  await render(<PollCard pollId="p1" onPlan={onPlan} />);
  await fireEvent.press(await screen.findByText(t("poll.plan")));
  expect(onPlan).toHaveBeenCalledWith(expect.objectContaining({ id: "a" }));
  await fireEvent.press(screen.getByText(t("poll.add")));
  expect(planWinner).toHaveBeenCalledWith("me", "a");
  expect(await screen.findByText(t("poll.added"))).toBeTruthy();
  await fireEvent.press(screen.getByRole("link", { name: /Heat/ }));
  expect(router.push).toHaveBeenCalledWith({ pathname: "/media/[id]", params: { id: "b" } });
  expect(votePoll).not.toHaveBeenCalled();
});

it("yalnızca açan bitirir, onay ister; başkası şikâyet edebilir", async () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  load.mockResolvedValue({ ...voted, userId: "me" });
  const view = await render(<PollCard pollId="p1" />);
  await fireEvent.press(await screen.findByText(t("poll.end")));
  expect(closePoll).not.toHaveBeenCalled();
  alert.mock.calls[0][2]?.[1].onPress?.();
  await waitFor(() => expect(closePoll).toHaveBeenCalledWith("p1"));
  alert.mockRestore();
  await view.unmount();

  load.mockResolvedValue(voted);
  await render(<PollCard pollId="p1" />);
  expect(await screen.findByText(t("poll.report"))).toBeTruthy();
  expect(screen.queryByText(t("poll.end"))).toBeNull();
});

it("akışta: anketi olmayan gönderide hiçbir şey çizilmez, soru tekrarlanmaz", async () => {
  load.mockResolvedValue(null);
  const view = await render(<PollCard postId="x" />);
  await waitFor(() => expect(load).toHaveBeenCalledWith({ postId: "x" }));
  expect(screen.queryByTestId("poll-card")).toBeNull();
  await view.unmount();

  load.mockResolvedValue(base);
  await render(<PollCard postId="y" />);
  expect(await screen.findByText(new RegExp(t("poll.namesHidden")))).toBeTruthy();
  expect(screen.queryByText("Hangisini izleyelim?")).toBeNull();
});

it("sohbette silinmiş anket ve bağlantı hatası", async () => {
  load.mockResolvedValue(null);
  const view = await render(<PollCard pollId="p1" />);
  expect(await screen.findByText(t("poll.unavailable"))).toBeTruthy();
  await view.unmount();
  load.mockRejectedValueOnce(new Error("ağ")).mockResolvedValue(voted);
  await render(<PollCard pollId="p2" />);
  await fireEvent.press(await screen.findByText(t("chatPost.loadFailed")));
  expect(await screen.findByText("Dune")).toBeTruthy();
});
