import { setHiddenCache } from "@/lib/hidden-cache";
import { getSuggestions } from "@/lib/suggestions";

jest.mock("@/lib/supabase", () => ({
  supabase: {
    functions: {
      invoke: jest.fn(async () => ({
        data: {
          results: [
            { id: "1", type: "anime" },
            { id: "2", type: "movie" },
          ],
        },
        error: null,
      })),
    },
  },
}));

it("kapatılan türleri yüklerken silmez (ekran süzer; tür yeniden açılınca hemen gelsin)", async () => {
  setHiddenCache(["anime"]);
  const r = await getSuggestions();
  expect(r.map((x) => x.type)).toEqual(["anime", "movie"]);
  setHiddenCache([]);
});
