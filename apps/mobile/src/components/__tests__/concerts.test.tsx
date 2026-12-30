import { fireEvent, render, screen } from "@testing-library/react-native";

import { ConcertButton } from "@/components/concert-button";
import { ConcertSheet } from "@/components/concert-sheet";
import { deleteConcert, listConcerts, saveConcert } from "@/lib/concerts";
import { t } from "@/lib/i18n";
import { registerForPush } from "@/lib/push";

jest.mock("@/lib/supabase", () => ({ supabase: {} }));
const mockAuth = { session: { user: { id: "me" } } };
jest.mock("@/providers/auth-provider", () => ({ useAuth: () => mockAuth }));
jest.mock("@/lib/concerts", () => ({ listConcerts: jest.fn(), saveConcert: jest.fn(), deleteConcert: jest.fn() }));
jest.mock("@/lib/push", () => ({ registerForPush: jest.fn() }));
jest.mock("@/components/date-field", () => ({ DateField: () => null }));

const concert = {
  id: "c1",
  personId: "am:1",
  artist: "Duman",
  photoUrl: null,
  day: "2099-03-12",
  venue: "PSM",
  remind: false,
};
beforeEach(() => jest.clearAllMocks());

it("sanatçı ve tarih olmadan kaydetmez; dolunca kaydedip kapanır", async () => {
  const onClose = jest.fn();
  jest.mocked(saveConcert).mockResolvedValue();
  await render(<ConcertSheet onClose={onClose} />);
  await fireEvent.press(screen.getByText(t("concert.add")));
  expect(screen.getByText(t("concert.artistRequired"))).toBeTruthy();
  await fireEvent.changeText(screen.getByPlaceholderText(t("concert.artistPlaceholder")), "Duman");
  await fireEvent.press(screen.getByText(t("concert.add")));
  expect(screen.getByText(t("concert.dayRequired"))).toBeTruthy();
  expect(saveConcert).not.toHaveBeenCalled();
});

it("takvimde seçili günle eklenir", async () => {
  const onClose = jest.fn();
  jest.mocked(saveConcert).mockResolvedValue();
  await render(<ConcertSheet day="2099-01-02" onClose={onClose} />);
  await fireEvent.changeText(screen.getByPlaceholderText(t("concert.artistPlaceholder")), "Duman");
  await fireEvent.press(screen.getByText(t("concert.add")));
  expect(saveConcert).toHaveBeenCalledWith(
    expect.objectContaining({ artist: "Duman", day: "2099-01-02", personId: null, remind: false }),
  );
  expect(onClose).toHaveBeenCalledWith(true);
});

it("silme ikinci dokunuşta olur", async () => {
  jest.mocked(deleteConcert).mockResolvedValue();
  const onClose = jest.fn();
  await render(<ConcertSheet concert={concert} onClose={onClose} />);
  await fireEvent.press(screen.getByText(t("concert.delete")));
  expect(deleteConcert).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText(t("concert.deleteConfirm")));
  expect(deleteConcert).toHaveBeenCalledWith("c1");
  expect(onClose).toHaveBeenCalledWith(true);
});

it("sanatçı sayfasında yalnızca yaklaşan konserler görünür", async () => {
  jest.mocked(listConcerts).mockResolvedValue([{ ...concert, id: "c0", day: "2020-01-01", venue: "Eski" }, concert]);
  await render(<ConcertButton artist={{ personId: "am:1", artist: "Duman", photoUrl: null }} />);
  expect(await screen.findByText(/PSM/)).toBeTruthy();
  expect(screen.queryByText(/Eski/)).toBeNull();
  expect(screen.getByText(t("concert.another"))).toBeTruthy();
});

it("hatırlatma baştan kapalı; açılınca kaydedilir, telefonda izin yoksa söylenir", async () => {
  jest.mocked(saveConcert).mockResolvedValue();
  jest.mocked(registerForPush).mockResolvedValue("denied");
  await render(<ConcertSheet concert={concert} onClose={jest.fn()} />);
  const toggle = screen.getByLabelText(t("concert.remind"));
  expect(toggle.props.value ?? toggle.props.on).toBe(false);
  await fireEvent(toggle, "valueChange", true);
  expect(await screen.findByText(t("concert.remindDenied"))).toBeTruthy();
  await fireEvent.press(screen.getByText(t("common.save")));
  expect(saveConcert).toHaveBeenCalledWith(expect.objectContaining({ id: "c1", remind: true }));
});
