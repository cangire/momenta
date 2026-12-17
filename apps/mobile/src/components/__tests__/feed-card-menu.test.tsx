import type { FeedItem } from "@momenta/shared";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Alert, Text } from "react-native";

import { FeedCardMenu, reportTarget } from "@/components/feed-card-menu";
import { markUnblocked, useBlockedIds } from "@/lib/blocked-store";
import { t } from "@/lib/i18n";

jest.mock("@/lib/report-error", () => ({ logError: jest.fn() }));
const mockBlock = jest.fn(() => Promise.resolve());
jest.mock("@/lib/social", () => ({ blockUser: (...a: unknown[]) => mockBlock(...(a as [])) }));
jest.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ session: { user: { id: "me" } } }) }));
jest.mock("@/components/report-sheet", () => ({
  ReportSheet: ({ visible, targetType, targetId }: { visible: boolean; targetType: string; targetId: string }) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Text: T } = require("react-native");
    return visible ? <T>{`report:${targetType}:${targetId}`}</T> : null;
  },
}));

const base = {
  at: "2026-12-17T10:00:00Z",
  user: { id: "u2", username: "ayse", displayName: "Ayşe", avatarUrl: null },
  media: { id: "m1", type: "movie", title: "Film", posterUrl: null },
  status: null,
  rating: null,
  body: null,
  hasSpoiler: false,
  list: null,
} as unknown as FeedItem;

function Blocked() {
  const ids = useBlockedIds();
  return <Text>{ids.has("u2") ? "gizli" : "görünür"}</Text>;
}

beforeEach(() => {
  markUnblocked("u2");
  jest.clearAllMocks();
});

it("şikâyet hedefi: içerik biliniyorsa içerik, değilse kişi", () => {
  expect(reportTarget({ ...base, kind: "meme", meme: { id: "mm" } } as FeedItem)).toEqual({ type: "meme", id: "mm" });
  expect(reportTarget({ ...base, kind: "post", post: { id: "pp" } } as FeedItem)).toEqual({ type: "post", id: "pp" });
  expect(reportTarget({ ...base, kind: "library" } as FeedItem)).toEqual({ type: "user", id: "u2" });
});

it("kendi paylaşımında menü yok", async () => {
  await render(<FeedCardMenu item={{ ...base, kind: "review", user: { ...base.user, id: "me" } } as FeedItem} />);
  expect(screen.queryByTestId("feed-card-menu")).toBeNull();
});

it("menüden şikâyet: içerik hedefiyle şikâyet penceresi açılır", async () => {
  await render(<FeedCardMenu item={{ ...base, kind: "meme", meme: { id: "mm" } } as FeedItem} />);
  await fireEvent.press(screen.getByTestId("feed-card-menu"));
  await fireEvent.press(screen.getByText(t("feedMenu.report")));
  await waitFor(() => expect(screen.getByText("report:meme:mm")).toBeTruthy());
});

it("menüden engelleme: onaylayınca kişi hemen gizlenir ve sunucuya yazılır", async () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation((_t, _m, buttons) => buttons?.[1]?.onPress?.());
  await render(
    <>
      <FeedCardMenu item={{ ...base, kind: "review" } as FeedItem} />
      <Blocked />
    </>,
  );
  expect(screen.getByText("görünür")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("feed-card-menu"));
  await fireEvent.press(screen.getByText(t("feedMenu.block", { name: "Ayşe" })));
  await waitFor(() => expect(screen.getByText("gizli")).toBeTruthy());
  expect(mockBlock).toHaveBeenCalledWith("me", "u2");
  alert.mockRestore();
});
