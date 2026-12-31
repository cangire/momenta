import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { PollSheet } from "@/components/poll-sheet";
import { t } from "@/lib/i18n";
import { mediaTypeLabels } from "@/lib/labels";
import { createPoll } from "@/lib/polls";

jest.mock("react-native-safe-area-context", () => ({
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  SafeAreaView: require("react-native").View,
}));
jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("@/lib/polls", () => ({ ...jest.requireActual("@/lib/polls"), createPoll: jest.fn() }));
jest.mock("@/components/media-link-picker", () => ({
  MediaSearchSheet: ({ onPick, types }: { onPick: (m: unknown) => void; types?: string[] }) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Text } = require("react-native");
    return [<Text key="t">{`türler:${types?.join(",") ?? "hepsi"}`}</Text>].concat(
      [1, 2, 3, 4, 5, 6, 7].map((n) => (
        <Text
          key={n}
          onPress={() => onPick({ id: `m${n}`, type: "movie", title: `Film ${n}`, posterUrl: "https://x/a.jpg" })}
        >
          {`seç ${n}`}
        </Text>
      )),
    );
  },
}));

const pick = async (...ns: number[]) => {
  await fireEvent.press(screen.getByText(t("poll.addOption")));
  for (const n of ns) await fireEvent.press(screen.getByText(`seç ${n}`));
};
const removeLabel = (n: number) => t("poll.removeOption", { title: `Film ${n}` });

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(createPoll).mockResolvedValue({ id: "p1", postId: null });
});

it("sohbete hazır soruyla anket açar", async () => {
  const onCreated = jest.fn();
  await render(<PollSheet groupId="g1" onClose={jest.fn()} onCreated={onCreated} />);
  expect(screen.getByText(t("poll.namesVisible"))).toBeTruthy();
  expect(screen.queryByText(t("post.followersOnly"))).toBeNull();
  await fireEvent.press(screen.getByText(t("poll.askWatch")));
  await pick(1, 2);
  await fireEvent.press(screen.getByText(t("poll.day")));
  await fireEvent.press(screen.getByText(t("poll.start")));
  await waitFor(() => expect(onCreated).toHaveBeenCalled());
  expect(createPoll).toHaveBeenCalledWith({
    question: t("poll.askWatch"),
    mediaIds: ["m1", "m2"],
    hours: 24,
    groupId: "g1",
    recommendationId: null,
    followersOnly: false,
  });
});

it("kişi sohbetinde adların görüneceğini söyler, takipçi seçeneği yok", async () => {
  await render(<PollSheet recommendationId="r1" onClose={jest.fn()} onCreated={jest.fn()} />);
  expect(screen.getByText(t("poll.namesVisible"))).toBeTruthy();
  expect(screen.queryByText(t("post.followersOnly"))).toBeNull();
});

it("eksik soru ya da tek içerikle açılmaz", async () => {
  await render(<PollSheet onClose={jest.fn()} onCreated={jest.fn()} />);
  await fireEvent.press(screen.getByText(t("poll.start")));
  expect(screen.getByText(t("poll.needQuestion"))).toBeTruthy();
  await fireEvent.press(screen.getByText(t("poll.askRead")));
  await pick(1);
  await fireEvent.press(screen.getByText(t("poll.start")));
  expect(screen.getByText(t("poll.needOptions"))).toBeTruthy();
  expect(createPoll).not.toHaveBeenCalled();
});

it("en çok 6 içerik; dokununca çıkar", async () => {
  await render(<PollSheet onClose={jest.fn()} onCreated={jest.fn()} />);
  await fireEvent.press(screen.getByText(t("poll.askWatch")));
  await pick(1, 2, 3, 4, 5, 6, 7);
  expect(screen.getByLabelText(removeLabel(6))).toBeTruthy();
  expect(screen.queryByLabelText(removeLabel(7))).toBeNull();
  await fireEvent.press(screen.getByLabelText(removeLabel(1)));
  expect(screen.queryByLabelText(removeLabel(1))).toBeNull();
});

it("denetimden geçmeyen sorunun nedeni gösterilir", async () => {
  jest.mocked(createPoll).mockRejectedValue(new Error("Bu metin uygun değil"));
  const onCreated = jest.fn();
  await render(<PollSheet onClose={jest.fn()} onCreated={onCreated} />);
  await fireEvent.press(screen.getByText(t("poll.askRead")));
  await pick(1, 2);
  await fireEvent.press(screen.getByText(t("poll.start")));
  expect(await screen.findByText("Bu metin uygun değil")).toBeTruthy();
  expect(onCreated).not.toHaveBeenCalled();
});

it("önce soru sorulur; arama sorunun türlerine bakar, kendi sorusunda hepsine", async () => {
  await render(<PollSheet onClose={jest.fn()} onCreated={jest.fn()} />);
  await fireEvent.press(screen.getByText(t("poll.addOption")));
  expect(screen.queryByText(/^türler:/)).toBeNull();
  expect(screen.getByText(t("poll.questionFirst"))).toBeTruthy();
  await fireEvent.press(screen.getByText(t("poll.askWatch")));
  expect(screen.queryByText(t("poll.questionFirst"))).toBeNull();
  await fireEvent.press(screen.getByText(t("poll.addOption")));
  expect(screen.getByText("türler:movie,tv,anime,youtube")).toBeTruthy();
  await fireEvent.changeText(screen.getByPlaceholderText(t("poll.questionPlaceholder")), "Tatilde ne yapalım?");
  expect(screen.getByText("türler:hepsi")).toBeTruthy();
});

it("tür düğmeleri aramayı daraltır; konu dışı tür de eklenebilir", async () => {
  await render(<PollSheet onClose={jest.fn()} onCreated={jest.fn()} />);
  await fireEvent.press(screen.getByText(t("poll.askWatch")));
  expect(screen.queryByText(mediaTypeLabels().game)).toBeNull();
  await fireEvent.press(screen.getByText(mediaTypeLabels().movie));
  await fireEvent.press(screen.getByText(t("poll.addOption")));
  expect(screen.getByText("türler:movie")).toBeTruthy();
  await fireEvent.press(screen.getByText(t("poll.otherTypes")));
  await fireEvent.press(screen.getByText(mediaTypeLabels().game));
  expect(screen.getByText("türler:movie,game")).toBeTruthy();
  await fireEvent.press(screen.getByText(t("poll.allTypes")));
  expect(screen.getByText("türler:hepsi")).toBeTruthy();
});

it("yazılan soruda adı geçen tür seçili gelir; anlaşılmazsa uyarır", async () => {
  await render(<PollSheet onClose={jest.fn()} onCreated={jest.fn()} />);
  const input = screen.getByPlaceholderText(t("poll.questionPlaceholder"));
  await fireEvent.changeText(input, "Tatilde ne yapalım?");
  expect(screen.getByText(t("poll.topicUnknown"))).toBeTruthy();
  await fireEvent.press(screen.getByText(t("poll.addOption")));
  expect(screen.getByText("türler:hepsi")).toBeTruthy();
  await fireEvent.changeText(input, "Hangi filmi izleyelim?");
  expect(screen.getByText("türler:movie")).toBeTruthy();
});
