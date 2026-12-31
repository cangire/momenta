import type { SearchResult } from "@momenta/shared";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";
import { Alert, Text } from "react-native";

import { MAX_PICK, PickRow, usePick } from "@/components/pick-mode";
import { t } from "@/lib/i18n";
import { libraryStatusLabel } from "@/lib/labels";
import { addManyToList, createList, getUserLists } from "@/lib/lists";

jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
jest.mock("@/lib/haptics", () => ({ tap: jest.fn() }));
jest.mock("@/lib/library", () => ({ saveLibraryEntries: jest.fn() }));
const mockAuth = { session: { user: { id: "me" } } };
jest.mock("@/providers/auth-provider", () => ({ useAuth: () => mockAuth }));
jest.mock("@/components/list-card", () => ({ ListCover: () => null }));
jest.mock("@/lib/lists", () => ({
  addManyToList: jest.fn(() => Promise.resolve()),
  addToList: jest.fn(),
  createList: jest.fn(() => Promise.resolve("yeni")),
  getUserLists: jest.fn(() => Promise.resolve([])),
  myListsWith: jest.fn(),
  removeFromList: jest.fn(),
}));

const item = (id: string, type = "music") => ({ id, type, title: id, genres: [] }) as unknown as SearchResult;
function Host({ items }: { items: SearchResult[] }) {
  const pick = usePick();
  return (
    <>
      <Text onPress={() => pick.start()}>başlat</Text>
      {items.map((i) => (
        <PickRow key={i.id} on={!!pick.picked?.has(i.id)} onPress={() => pick.toggle(i)}>
          <Text>{i.title}</Text>
        </PickRow>
      ))}
      {pick.bar}
    </>
  );
}
const press = (label: string) => act(async () => fireEvent.press(screen.getByText(label)));
beforeEach(() => jest.clearAllMocks());

it("seçilen şarkılar var olan listeye topluca eklenir, sonra liste açılabilir", async () => {
  jest
    .mocked(getUserLists)
    .mockResolvedValue([{ id: "l1", title: "Yol", itemCount: 2, isPublic: true, covers: [] }] as never);
  await render(<Host items={[item("a"), item("b")]} />);
  await press("başlat");
  await press("a");
  await press("b");
  await press(t("addToList.title"));
  await press("Yol");
  expect(addManyToList).toHaveBeenCalledWith("l1", ["a", "b"]);
  expect(screen.getByText(t("search.pick.addedToList", { count: 2, title: "Yol" }))).toBeTruthy();
  await press(t("search.pick.openList"));
  expect(router.push).toHaveBeenCalledWith({ pathname: "/list/[id]", params: { id: "l1" } });
});

it("yeni liste oluşturup hepsini ona ekler", async () => {
  jest.mocked(getUserLists).mockResolvedValue([]);
  await render(<Host items={[item("a"), item("b")]} />);
  await press("başlat");
  await press("a");
  await press("b");
  await press(t("addToList.title"));
  await fireEvent.changeText(screen.getByPlaceholderText(t("addToList.newPlaceholder")), "Yaz");
  await act(async () => fireEvent.press(screen.getByLabelText(t("common.a11y.add"))));
  expect(createList).toHaveBeenCalledWith(expect.objectContaining({ title: "Yaz" }));
  expect(addManyToList).toHaveBeenCalledWith("yeni", ["a", "b"]);
  expect(screen.getByText(t("search.pick.addedToList", { count: 2, title: "Yaz" }))).toBeTruthy();
});

it("tek türde kendi durum adları, karışıkta ortak adlar", async () => {
  await render(<Host items={[item("film", "movie"), item("kitap", "book")]} />);
  await press("başlat");
  await press("film");
  expect(screen.getByText(libraryStatusLabel("movie", "completed"))).toBeTruthy();
  await press("kitap");
  expect(screen.getByText(t("search.pick.completed"))).toBeTruthy();
});

it("en fazla sınır kadar seçilir", async () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  let pick!: ReturnType<typeof usePick>;
  function Grab() {
    // eslint-disable-next-line react-hooks/globals -- test: kancayı dışarı ver
    pick = usePick();
    return null;
  }
  await render(<Grab />);
  await act(async () => pick.start());
  for (let i = 0; i <= MAX_PICK; i++) await act(async () => pick.toggle(item(`x${i}`)));
  expect(pick.picked!.size).toBe(MAX_PICK);
  expect(alert).toHaveBeenCalledWith(t("search.pick.max", { count: MAX_PICK }));
});
