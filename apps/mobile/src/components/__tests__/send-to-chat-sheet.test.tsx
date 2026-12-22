import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Alert } from "react-native";

import { SendToChatSheet } from "@/components/send-to-chat-sheet";

jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
jest.mock("@/lib/haptics", () => ({ success: jest.fn() }));
jest.mock("@/lib/groups", () => ({ getMyGroups: async () => [{ id: "g1", name: "Film kulübü", memberCount: 4 }] }));

const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
beforeEach(() => alert.mockClear());

const sheet = (onSend: jest.Mock, onClose: jest.Mock) => (
  <SendToChatSheet title="Paylaşımı gönder" sentBody={(n) => `${n} tamam`} onSend={onSend} onClose={onClose} />
);

it("seçilen sohbete gönderir, kapanır ve haber verir", async () => {
  const onSend = jest.fn().mockResolvedValue(undefined);
  const onClose = jest.fn();
  await render(sheet(onSend, onClose));
  await fireEvent.press(await screen.findByText("Film kulübü"));
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(onSend).toHaveBeenCalledWith("g1");
  expect(alert.mock.calls[0][1]).toBe("Film kulübü tamam");
});

it("gönderilemezse açık kalır ve söyler", async () => {
  const onClose = jest.fn();
  await render(sheet(jest.fn().mockRejectedValue(new Error("x")), onClose));
  await fireEvent.press(await screen.findByText("Film kulübü"));
  await waitFor(() => expect(alert).toHaveBeenCalled());
  expect(onClose).not.toHaveBeenCalled();
});
