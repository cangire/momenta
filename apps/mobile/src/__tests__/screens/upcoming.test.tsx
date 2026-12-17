import { act, render, screen } from "@testing-library/react-native";

import UpcomingScreen from "@/app/(app)/upcoming";
import { createSupabaseMock } from "@/test-utils/supabase-mock";

const mockDb = createSupabaseMock();
jest.mock("@/lib/supabase", () => ({
  get supabase() {
    return mockDb.supabase;
  },
}));
jest.mock("expo-router", () => ({ Link: ({ children }: { children: unknown }) => children }));
jest.mock("react-native-safe-area-context", () => ({
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  SafeAreaView: require("react-native").View,
}));
jest.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ session: { user: { id: "me" } } }) }));
let mockHidden = new Set<string>();
jest.mock("@/lib/content-types", () => ({ useHiddenTypes: () => mockHidden }));

const item = (id: string, type: string, title: string) => ({
  id,
  type,
  title,
  originalTitle: null,
  year: 2027,
  posterUrl: null,
  genres: [],
  releaseDate: "2027-02-05",
  releaseLabel: null,
});

beforeEach(() => {
  mockDb.reset();
  mockHidden = new Set();
  mockDb.respond("fn:upcoming", {
    data: {
      shelves: [
        { key: "upcoming_anime", title: "Yakında başlayacak animeler", items: [item("a1", "anime", "Anime Bir")] },
        { key: "upcoming_manga", title: "Yakında başlayacak mangalar", items: [item("m1", "manga", "Manga Bir")] },
      ],
    },
  });
  mockDb.respond("from:user_library", { data: [] });
});

it("manga rafı görünür", async () => {
  await render(<UpcomingScreen />);
  await act(async () => {});
  expect(screen.getByText("Yakında başlayacak mangalar")).toBeTruthy();
  expect(screen.getAllByText("Manga Bir").length).toBeGreaterThan(0);
});

it("gizlenen türün rafı gösterilmez", async () => {
  mockHidden = new Set(["manga"]);
  await render(<UpcomingScreen />);
  await act(async () => {});
  expect(screen.queryByText("Yakında başlayacak mangalar")).toBeNull();
  expect(screen.getByText("Yakında başlayacak animeler")).toBeTruthy();
});
