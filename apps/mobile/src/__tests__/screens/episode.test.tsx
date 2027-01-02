import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import EpisodeScreen from "@/app/(app)/episode";
import { t } from "@/lib/i18n";
import { createSupabaseMock } from "@/test-utils/supabase-mock";

const mockDb = createSupabaseMock();
jest.mock("@/lib/supabase", () => ({
  get supabase() {
    return mockDb.supabase;
  },
}));
const mockSetParams = jest.fn();
jest.mock("expo-router", () => ({
  Link: ({ children }: { children: unknown }) => children,
  router: { setParams: (...a: unknown[]) => mockSetParams(...a) },
  useLocalSearchParams: () => ({ media: "m", season: "2", episode: "5" }),
}));
jest.mock("react-native-safe-area-context", () => ({
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  SafeAreaView: require("react-native").View,
}));
jest.mock("@/components/meme-picker", () => ({ MemePicker: () => null }));
jest.mock("@/components/meme-view", () => ({ MemeView: () => null }));
jest.mock("@/components/reaction-button", () => ({ ReactionButton: () => null }));
jest.mock("@/components/poster-image", () => ({ PosterImage: () => null }));
jest.mock("@/components/people-row", () => ({ PersonAvatar: () => null }));
jest.mock("@/components/report-sheet", () => ({ ReportSheet: () => null }));
jest.mock("@/lib/haptics", () => ({ tap: jest.fn() }));
jest.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ session: { user: { id: "me" } } }) }));
jest.mock("@expo/vector-icons/Ionicons", () => () => null);

const page = (viewer_episode: number) =>
  mockDb.respond("rpc:episode_page", {
    data: [
      {
        id: "thread",
        media_title: "Dizi",
        media_type: "tv",
        poster_url: null,
        season_episodes: [10, 8],
        viewer_status: "in_progress",
        viewer_season: 2,
        viewer_episode,
      },
    ],
  });
const comment = {
  id: "c1",
  created_at: "2026-12-26T10:00:00Z",
  body: "Finali kim bekliyordu",
  is_critique: false,
  user_id: "u2",
  username: "ayse",
  display_name: null,
  avatar_url: null,
};

beforeEach(() => {
  mockDb.reset();
  jest.clearAllMocks();
  mockDb.respond("rpc:episode_talks", { data: [{ season: 1, episode: 3, n: 4 }] });
  mockDb.respond("rpc:comment_list", { data: [comment] });
});

it("bölüme gelmeyene yorum kapalı, dokununca açılır", async () => {
  page(4);
  await render(<EpisodeScreen />);
  const hidden = await screen.findByText(t("episodeTalk.mightSpoil"));
  expect(screen.queryByText(comment.body)).toBeNull();
  await fireEvent.press(hidden);
  expect(screen.getByText(comment.body)).toBeTruthy();
});

it("bölümü izleyen yorumu görür, yorumu bölümün yeriyle gönderir", async () => {
  page(5);
  mockDb.respond("fn:community", { data: { id: "c2" } });
  await render(<EpisodeScreen />);
  expect(await screen.findByText(comment.body)).toBeTruthy();
  await fireEvent.changeText(screen.getByPlaceholderText(t("communityComments.placeholder")), "Çok iyiydi");
  await fireEvent.press(screen.getByText(t("common.send")));
  await waitFor(() => expect(mockDb.count("fn:community")).toBe(1));
  expect(JSON.stringify(mockDb.call("fn:community", 0))).toContain('"episode":{"mediaId":"m","season":2,"episode":5}');
});

it("önceki / sonraki ve konuşulan diğer bölümlere geçilir", async () => {
  page(5);
  await render(<EpisodeScreen />);
  await fireEvent.press(await screen.findByLabelText(new RegExp(t("episodeTalk.next"))));
  expect(mockSetParams).toHaveBeenLastCalledWith({ season: "2", episode: "6" });
  await fireEvent.press(screen.getByText(t("libraryPoster.progress", { season: 1, episode: 3 })));
  expect(mockSetParams).toHaveBeenLastCalledWith({ season: "1", episode: "3" });
});
