import { render, waitFor } from "@testing-library/react-native";
import { Text } from "react-native";

import { LocaleProvider } from "../locale-provider";

const mockEq = jest.fn();
const mockUpdate = jest.fn((_row: unknown) => ({ eq: mockEq }));
const mockLogError = jest.fn();

jest.mock("@/lib/report-error", () => ({ logError: (...a: unknown[]) => mockLogError(...a) }));
jest.mock("@/lib/supabase", () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: { user: { id: "u1" } } } }),
      onAuthStateChange: (cb: (event: string) => void) => {
        cb("INITIAL_SESSION");
        return { data: { subscription: { unsubscribe: () => {} } } };
      },
    },
    from: () => ({ update: mockUpdate }),
  },
}));

beforeEach(() => jest.clearAllMocks());

// `locale` sütununun okuma izni yok: süzgece konunca sunucu isteğin tamamını reddediyor, dil hiç kaydedilmiyordu.
test("oturum açılınca dil profile yazılır; süzgeçte yalnızca kimlik vardır", async () => {
  mockEq.mockResolvedValue({ error: null });
  await render(
    <LocaleProvider>
      <Text>içerik</Text>
    </LocaleProvider>,
  );
  await waitFor(() => expect(mockEq).toHaveBeenCalledWith("id", "u1"));
  expect(mockUpdate).toHaveBeenCalledWith({ locale: expect.stringMatching(/^(tr|en)$/) });
  expect(mockEq).toHaveBeenCalledTimes(1);
  expect(mockLogError).not.toHaveBeenCalled();
});

test("dil kaydedilemezse hata bildirilir", async () => {
  const error = { code: "42501", message: "permission denied" };
  mockEq.mockResolvedValue({ error });
  await render(
    <LocaleProvider>
      <Text>içerik</Text>
    </LocaleProvider>,
  );
  await waitFor(() => expect(mockLogError).toHaveBeenCalledWith(error, "locale.sync"));
});
