import { isPeopleStripItem, sectionsWithPeopleStrip, withPeopleStrip } from "@/lib/people-strip";

const keys = (list: unknown[]) => list.map((x) => (isPeopleStripItem(x) ? "STRIP" : x));

it("düz listede 5. karttan sonra bir kez girer", () => {
  expect(keys(withPeopleStrip([1, 2, 3, 4, 5, 6, 7]))).toEqual([1, 2, 3, 4, 5, "STRIP", 6, 7]);
});

it("kısa listede sona girer, boş listeye girmez", () => {
  expect(keys(withPeopleStrip([1, 2]))).toEqual([1, 2, "STRIP"]);
  expect(withPeopleStrip([])).toEqual([]);
});

it("günlere bölünmüş listede toplam 5. karttan sonra girer", () => {
  const out = sectionsWithPeopleStrip([
    { title: "Bugün", data: [1, 2, 3] },
    { title: "Dün", data: [4, 5, 6] },
  ]);
  expect(out.map((s) => keys(s.data))).toEqual([
    [1, 2, 3],
    [4, 5, "STRIP", 6],
  ]);
  expect(out[1].title).toBe("Dün");
});

it("günlere bölünmüş kısa listede son günün sonuna girer, boşsa girmez", () => {
  expect(sectionsWithPeopleStrip([{ data: [1] }, { data: [2] }]).map((s) => keys(s.data))).toEqual([[1], [2, "STRIP"]]);
  expect(sectionsWithPeopleStrip([])).toEqual([]);
});
