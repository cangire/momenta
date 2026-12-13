import { Alert } from "react-native";

import { AiPausedError } from "@/lib/ai-error";
import { logError, showError } from "@/lib/report-error";

const mockCapture = jest.fn();
jest.mock("@/lib/sentry", () => ({ Sentry: { captureException: (...a: unknown[]) => mockCapture(...a) } }));

beforeEach(() => {
  mockCapture.mockClear();
  jest.spyOn(console, "warn").mockImplementation(() => {});
});

describe("logError", () => {
  it("kod hatasını yeriyle Sentry'ye yazar", () => {
    const e = new TypeError("x is not a function");
    logError(e, "test.where");
    expect(mockCapture).toHaveBeenCalledWith(e, { tags: { where: "test.where" } });
  });

  it("geçici ağ hatalarını Sentry'ye yazmaz", () => {
    logError(new TypeError("Network request failed"), "a");
    logError(new Error("Failed to fetch"), "b");
    logError({ name: "FunctionsFetchError" }, "c");
    expect(mockCapture).not.toHaveBeenCalled();
  });

  it("yapay zekâ acil durdurmasını (ai_paused) Sentry'ye yazmaz", () => {
    logError(new AiPausedError(), "a");
    expect(mockCapture).not.toHaveBeenCalled();
  });
});

describe("showError", () => {
  it("yazar ve kullanıcıya uyarı gösterir", () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    showError(new Error("boom"), "test.show", "Silinemedi");
    expect(mockCapture).toHaveBeenCalledTimes(1);
    expect(alert).toHaveBeenCalledWith("Hata", "Silinemedi");
  });
});
