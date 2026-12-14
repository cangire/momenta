import type { PersonSummary } from "@momenta/shared";

import { isAuthor, isCompany, peopleGroupDefs } from "@/components/search/helpers";

const person = (id: string, role: string): PersonSummary => ({ id, name: id, role, photoUrl: null, knownFor: null });

// Rol metni isteğin diline göre gelir ("Stüdyo" / "Studio"): gruplama kimlik önekine bakar.
it.each([
  ["igdb:1", "Studio", "companies"],
  ["igdb:1", "Stüdyo", "companies"],
  ["tmdbco:2", "Production company", "companies"],
  ["ol:OL1A", "Author", "authors"],
  ["oa:A5", "Akademisyen", "authors"],
  ["tmdb:3", "Director", "people"],
  ["am:4", "Artist", "people"],
])("%s (%s) → %s", (id, role, group) => {
  const p = person(id, role);
  expect(peopleGroupDefs().find((g) => g.match(p))?.key).toBe(group);
});

it("rol metni grup belirlemez", () => {
  expect(isCompany(person("tmdb:3", "Stüdyo"))).toBe(false);
  expect(isAuthor(person("tmdb:3", "Yazar"))).toBe(false);
});
