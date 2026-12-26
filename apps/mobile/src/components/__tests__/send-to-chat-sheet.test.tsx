import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Alert } from "react-native";

import { SendToChatSheet } from "@/components/send-to-chat-sheet";
import { getMyGroups } from "@/lib/groups";
import { t } from "@/lib/i18n";
import { getThreads, listMutuals } from "@/lib/social";
import { router } from "expo-router";

jest.mock("@expo/vector-icons/Ionicons", () => () => null);
jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
jest.mock("react-native-safe-area-context", () => ({
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  SafeAreaView: require("react-native").View,
}));
jest.mock("@/components/people-row", () => ({ PersonAvatar: () => null }));
jest.mock("@/lib/haptics", () => ({ success: jest.fn() }));
jest.mock("@/lib/groups", () => ({ getMyGroups: jest.fn() }));
jest.mock("@/lib/social", () => ({ getThreads: jest.fn(), listMutuals: jest.fn() }));
const mockAuth = { session: { user: { id: "me" } } };
jest.mock("@/providers/auth-provider", () => ({ useAuth: () => mockAuth }));

const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
const person = (id: string, displayName: string) => ({ id, username: id, displayName, avatarUrl: null });
beforeEach(() => {
  jest.clearAllMocks();
  jest
    .mocked(getMyGroups)
    .mockResolvedValue([
      { id: "g1", name: "Film kulübü", memberCount: 4, updatedAt: "2026-12-05", lastMessage: null } as never,
    ]);
  jest.mocked(listMutuals).mockResolvedValue([person("zeynep", "Zeynep"), person("isil", "Işıl")] as never);
  jest
    .mocked(getThreads)
    .mockResolvedValue([
      { id: "r1", other: person("zeynep", "Zeynep"), createdAt: "2026-12-09", lastMessage: null, unread: 0 } as never,
    ]);
});

const sheet = (onSend: jest.Mock, onClose = jest.fn()) => (
  <SendToChatSheet title="Paylaşımı gönder" sentBody={(n) => `${n} tamam`} onSend={onSend} onClose={onClose} />
);

it("kişiler ve gruplar tek listede: son konuşulan önce, kişi bir kez", async () => {
  await render(sheet(jest.fn()));
  await screen.findByText("Zeynep");
  const names = screen.getAllByText(/^(Zeynep|Film kulübü|Işıl)$/).map((n) => n.props.children);
  expect(names).toEqual(["Zeynep", "Film kulübü", "Işıl"]);
});

it("arama kişi ve grup adında, aksansız da bulur", async () => {
  await render(sheet(jest.fn()));
  await screen.findByText("Işıl");
  await fireEvent.changeText(screen.getByPlaceholderText(t("inbox.search")), "isil");
  expect(screen.getByText("Işıl")).toBeTruthy();
  expect(screen.queryByText("Film kulübü")).toBeNull();
  await fireEvent.changeText(screen.getByPlaceholderText(t("inbox.search")), "KULÜB");
  expect(screen.getByText("Film kulübü")).toBeTruthy();
  await fireEvent.changeText(screen.getByPlaceholderText(t("inbox.search")), "yok");
  expect(screen.getByText(t("chatPicker.noMatch"))).toBeTruthy();
});

it("kişiye gönderir, kapanır; 'Sohbete git' o sohbeti açar", async () => {
  const onSend = jest.fn().mockResolvedValue("r7");
  const onClose = jest.fn();
  await render(sheet(onSend, onClose));
  await fireEvent.press(await screen.findByText("Işıl"));
  await waitFor(() => expect(alert).toHaveBeenCalled());
  expect(onSend).toHaveBeenCalledWith({ kind: "person", id: "isil" });
  expect(onClose).toHaveBeenCalled();
  expect(alert.mock.calls[0][1]).toBe("Işıl tamam");
  alert.mock.calls[0][2]![1].onPress!();
  expect(router.push).toHaveBeenCalledWith({ pathname: "/recommendation/[id]", params: { id: "r7" } });
});

it("gönderilemezse açık kalır ve söyler", async () => {
  const onClose = jest.fn();
  await render(sheet(jest.fn().mockRejectedValue(new Error("x")), onClose));
  await fireEvent.press(await screen.findByText("Film kulübü"));
  await waitFor(() => expect(alert).toHaveBeenCalledWith(t("sendToChat.sendFailed")));
  expect(onClose).not.toHaveBeenCalled();
});

it("hiçbir şey yüklenemezse 'kimse yok' demez, yeniden denenir", async () => {
  for (const f of [getMyGroups, getThreads, listMutuals])
    jest.mocked(f as jest.Mock).mockRejectedValueOnce(new Error("ağ"));
  await render(sheet(jest.fn()));
  await fireEvent.press(await screen.findByText(t("common.retry")));
  expect(await screen.findByText("Işıl")).toBeTruthy();
});
