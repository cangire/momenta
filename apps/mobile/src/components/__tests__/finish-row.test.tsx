import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { FinishRow } from "@/components/finish-row";
import { finishVerb } from "@/lib/finish";
import { t } from "@/lib/i18n";
import { createSupabaseMock } from "@/test-utils/supabase-mock";

const mockDb = createSupabaseMock();
jest.mock("@/lib/supabase", () => ({
  get supabase() {
    return mockDb.supabase;
  },
}));
jest.mock("@/lib/haptics", () => ({ tap: jest.fn() }));
jest.mock("@expo/vector-icons/Ionicons", () => () => null);
const mockField = { value: "", onChange: (_iso: string) => {} };
jest.mock("@/components/date-field", () => ({
  DateField: (p: { value: string; onChange: (iso: string) => void }) => {
    Object.assign(mockField, { value: p.value, onChange: p.onChange });
    return null;
  },
}));

const row = (finished_on: string | null, past_finishes: (string | null)[] = []) =>
  mockDb.respond("from:user_library", { data: { status: "completed", finished_on, past_finishes } });
const show = (onChange = jest.fn()) =>
  render(<FinishRow userId="u" mediaId="m" type="book" syncKey={0} onChange={onChange} />);

beforeEach(() => mockDb.reset());

it("tarih düzeltilir; temizlenince belirsiz (null) yazılır", async () => {
  row("2026-12-26");
  const onChange = jest.fn();
  await show(onChange);
  await waitFor(() => expect(mockField.value).toBe("2026-12-26"));
  mockDb.respond("from:user_library", { data: null });
  row("2023-05-01");
  mockField.onChange("2023-05-01");
  await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));
  expect(mockDb.call("from:user_library", 1).args("update")).toEqual([[{ finished_on: "2023-05-01" }]]);
  await waitFor(() => expect(mockField.value).toBe("2023-05-01"));
  mockDb.respond("from:user_library", { data: null });
  row(null);
  mockField.onChange("");
  await waitFor(() => expect(onChange).toHaveBeenCalledTimes(2));
  expect(mockDb.call("from:user_library", 3).args("update")).toEqual([[{ finished_on: null }]]);
});

it("tekrar okudum: önceki tarihler görünür, geri alınabilir", async () => {
  row("2024-05-31");
  await show();
  await screen.findByText(t("finishRow.again.read"));
  expect(screen.queryByText(t("finishRow.undo"))).toBeNull();
  row("2026-12-26", [null, "2024-05-31"]);
  await fireEvent.press(screen.getByText(t("finishRow.again.read")));
  expect(await screen.findByText(t("finishRow.undo"))).toBeTruthy();
  expect(screen.getByText(/^3\. kez .*2024, Tarih belirsiz$/)).toBeTruthy();
  expect(mockDb.count("rpc:finish_again")).toBe(1);
  row("2024-05-31");
  await fireEvent.press(screen.getByText(t("finishRow.undo")));
  await waitFor(() => expect(screen.queryByText(t("finishRow.undo"))).toBeNull());
  expect(mockDb.count("rpc:undo_finish_again")).toBe(1);
});

it("sunucuda alan yoksa satır yok", async () => {
  mockDb.respond("from:user_library", { data: null, error: { code: "42703", message: "yok" } });
  await show();
  expect(screen.queryByTestId("finish-row")).toBeNull();
});

it("fiil türe göre", () => {
  expect([finishVerb("tv"), finishVerb("manga"), finishVerb("audiobook"), finishVerb("game")]).toEqual([
    "watch",
    "read",
    "listen",
    "play",
  ]);
});
