import { deleteConcert, isMusician, listConcerts, saveConcert } from "@/lib/concerts";
import { createSupabaseMock } from "@/test-utils/supabase-mock";

const mockDb = createSupabaseMock();
jest.mock("@/lib/supabase", () => ({
  get supabase() {
    return mockDb.supabase;
  },
}));
beforeEach(() => mockDb.reset());

it("konserlerim tarih sırasıyla, istenirse tek sanatçı için gelir", async () => {
  mockDb.respond("from:concerts", {
    data: [
      { id: "c1", person_id: "am:1", artist: "Duman", photo_url: null, day: "2027-03-12", venue: "PSM", remind: true },
    ],
  });
  expect(await listConcerts("u1", "am:1")).toEqual([
    { id: "c1", personId: "am:1", artist: "Duman", photoUrl: null, day: "2027-03-12", venue: "PSM", remind: true },
  ]);
  const call = mockDb.call("from:concerts");
  expect(call.args("eq")).toEqual([
    ["user_id", "u1"],
    ["person_id", "am:1"],
  ]);
  expect(call.first("order")).toBe("day");
});

it("yeni konser eklenir, boş yer null olur; id varsa güncellenir; silinir", async () => {
  const c = { personId: null, artist: " Duman ", photoUrl: null, day: "2027-03-12", venue: " ", remind: false };
  await saveConcert(c);
  expect(mockDb.call("from:concerts").first("insert")).toEqual({
    artist: "Duman",
    day: "2027-03-12",
    venue: null,
    remind: false,
    person_id: null,
    photo_url: null,
  });
  await saveConcert({ ...c, id: "c1", venue: "PSM" });
  expect(mockDb.call("from:concerts", 1).first("update")).toEqual({
    artist: "Duman",
    day: "2027-03-12",
    venue: "PSM",
    remind: false,
  });
  expect(mockDb.call("from:concerts", 1).args("eq")).toEqual([["id", "c1"]]);
  await deleteConcert("c1");
  expect(mockDb.call("from:concerts", 2).args("eq")).toEqual([["id", "c1"]]);
});

it("sunucu hatası yukarı iletilir", async () => {
  mockDb.respond("from:concerts", { error: { message: "x" } });
  await expect(deleteConcert("c1")).rejects.toBeTruthy();
});

it("konser düğmesi yalnızca müzikte", () => {
  expect(isMusician("am:123")).toBe(true);
  expect(isMusician("tmdb:123")).toBe(false);
});
