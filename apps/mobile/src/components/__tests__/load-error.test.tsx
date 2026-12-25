import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { LoadError } from "@/components/load-error";
import { OfflinePill } from "@/components/offline-pill";
import { t } from "@/lib/i18n";
import { requestFailed, requestSucceeded, setProbe } from "@/lib/network-status";

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

afterEach(() => requestSucceeded());

it("tekrar dene düğmesi yeniden yükler", async () => {
  const retry = jest.fn();
  await render(<LoadError onRetry={retry} />);
  expect(retry).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText(t("common.retry")));
  expect(retry).toHaveBeenCalledTimes(1);
});

it("bağlantı kopunca not çıkar; dönünce not kalkar ve liste kendiliğinden yüklenir", async () => {
  const retry = jest.fn();
  await render(
    <>
      <OfflinePill />
      <LoadError onRetry={retry} />
    </>,
  );
  setProbe(() => Promise.reject(new TypeError("Network request failed")));
  await act(async () => requestFailed(new TypeError("Network request failed")));
  await waitFor(() => expect(screen.getByText(t("common.offline"))).toBeTruthy());
  await act(async () => requestSucceeded());
  expect(screen.queryByText(t("common.offline"))).toBeNull();
  expect(retry).toHaveBeenCalledTimes(1);
});
