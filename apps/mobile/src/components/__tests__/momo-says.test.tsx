import { act, fireEvent, render, screen } from "@testing-library/react-native";

import { MomoSays } from "@/components/momo-says";
import { setMomoHidden, setMomoQuiet } from "@/lib/momo";
import { emitMomoMoment } from "@/lib/momo-moment";
import { momoSays, takeTurn } from "@/lib/momo-says";
import { momoTopic, rememberSaid } from "@/lib/momo-topic";
import { t } from "@/lib/i18n";

jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("expo-router", () => ({ useFocusEffect: jest.fn() }));
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 40 }) }));
jest.mock("@expo/vector-icons/Ionicons", () => () => null);
jest.mock("@/lib/feedback", () => ({ reportAiOutput: jest.fn() }));
jest.mock("@/lib/momo-topic", () => ({ momoTopic: jest.fn(), rememberSaid: jest.fn() }));
jest.mock("@/lib/momo-says", () => ({ takeTurn: jest.fn(), momoSays: jest.fn() }));

const says = () => screen.queryByTestId("momo-says");
const moment = () => act(async () => emitMomoMoment({ mediaId: "m1", kind: "completed" }));

beforeEach(async () => {
  jest.useFakeTimers();
  jest.mocked(takeTurn).mockReset().mockResolvedValue(1);
  jest.mocked(momoSays).mockReset().mockResolvedValue({ text: "Bitti!", ai: false });
  jest
    .mocked(momoTopic)
    .mockReset()
    .mockImplementation(async (m) => ({ ...m, topic: m.kind, said: [] }));
  jest.mocked(rememberSaid).mockReset().mockResolvedValue(undefined);
  await setMomoHidden(false);
});
afterEach(() => jest.useRealTimers());

it("söz çıkar ve kendiliğinden kaybolur; dokununca hemen kapanır", async () => {
  await render(<MomoSays />);
  await moment();
  expect(screen.getByText("Bitti!")).toBeTruthy();
  // Üstte: bölüm ilerletme düğmelerini kapatmaz.
  expect(says()).toHaveStyle({ top: 92 });
  await act(async () => jest.advanceTimersByTime(7000));
  expect(says()).toBeNull();
  await moment();
  await fireEvent.press(screen.getByText("Bitti!"));
  expect(says()).toBeNull();
});

it("bildirme düğmesi yalnızca yapay zekânın cümlesinde", async () => {
  await render(<MomoSays />);
  await moment();
  expect(screen.queryByLabelText(t("aiReport.button"))).toBeNull();
  jest.mocked(momoSays).mockResolvedValue({ text: "Mırr", ai: true });
  await moment();
  expect(screen.getByLabelText(t("aiReport.button"))).toBeTruthy();
});

it("söylenen hatırlanır; konuşmaya değmeyen anda günlük hak harcanmaz", async () => {
  await render(<MomoSays />);
  await moment();
  expect(rememberSaid).toHaveBeenCalledWith(expect.objectContaining({ topic: "completed" }), "Bitti!");
  jest.mocked(takeTurn).mockClear();
  jest.mocked(momoTopic).mockResolvedValue(null);
  await moment();
  expect(takeTurn).not.toHaveBeenCalled();
});

it("hak dolduysa ya da kedi kapalıysa söz yok", async () => {
  await render(<MomoSays />);
  jest.mocked(takeTurn).mockResolvedValue(null);
  await moment();
  expect(says()).toBeNull();
  expect(momoSays).not.toHaveBeenCalled();
  jest.mocked(takeTurn).mockClear();
  await act(async () => setMomoHidden(true));
  await moment();
  expect(takeTurn).not.toHaveBeenCalled();
});

it("yorumlar kapalıysa söz yok ve sunucuya gidilmez; yeniden açılınca konuşur", async () => {
  await setMomoQuiet(true);
  await render(<MomoSays />);
  await moment();
  expect(says()).toBeNull();
  expect(takeTurn).not.toHaveBeenCalled();
  expect(momoSays).not.toHaveBeenCalled();
  await act(async () => setMomoQuiet(false));
  await moment();
  expect(says()).toBeTruthy();
});
