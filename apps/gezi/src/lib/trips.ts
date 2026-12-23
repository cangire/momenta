// Rehber üzerindeki değişiklikler: hepsi yeni nesne döndüren saf fonksiyonlar.
import type { Guide } from "@/lib/guides";
import { chooseStops, spread } from "@/lib/plan";
import type { City, Currency, Place, Stop, Tier, Trip } from "@/lib/types";

export const MAX_DAYS = 30;
let seq = 0;
export const newId = () =>
  `${Date.now().toString(36)}-${(seq++).toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

const toStop = (p: Place): Stop => ({ ...p, id: newId(), done: false });

const base = { picks: {}, expenses: [] };

/** Şehir rehberinin kopyası: bütün duraklar günlere dağıtılır. */
export const tripFromCity = (city: City, days: number, people: number, tier: Tier): Trip => ({
  ...base,
  id: newId(),
  name: `${city.name} rehberim`,
  cityId: city.id,
  currency: city.currency,
  people,
  tier,
  days: spread(city.places.map(toStop), days),
});

export const tripFromOffer = (
  o: { city: City; tier: Tier },
  w: Parameters<typeof chooseStops>[1] & { people: number },
): Trip => ({
  ...tripFromCity(o.city, w.days, w.people, o.tier),
  name: `${o.city.name} planım`,
  days: spread(chooseStops(o.city, w).map(toStop), w.days),
});

export const emptyTrip = (name: string, days: number, currency: Currency): Trip => ({
  ...base,
  id: newId(),
  name,
  cityId: null,
  currency,
  people: 2,
  tier: 1,
  days: Array.from({ length: days }, () => []),
});

export const addStop = (t: Trip, day: number, p: Place): Trip => ({
  ...t,
  days: t.days.map((d, i) => (i === day ? [...d, toStop(p)] : d)),
});

export const toggleStop = (t: Trip, id: string): Trip => ({
  ...t,
  days: t.days.map((d) => d.map((s) => (s.id === id ? { ...s, done: !s.done } : s))),
});

export const removeStop = (t: Trip, id: string): Trip => ({
  ...t,
  days: t.days.map((d) => d.filter((s) => s.id !== id)),
});

/** Bir sıra yukarı / aşağı; günün ucundaysa komşu güne geçer. */
export function moveStop(t: Trip, id: string, dir: -1 | 1): Trip {
  const day = t.days.findIndex((d) => d.some((s) => s.id === id));
  if (day < 0) return t;
  const days = t.days.map((d) => [...d]);
  const i = days[day].findIndex((s) => s.id === id);
  const to = i + dir;
  if (to >= 0 && to < days[day].length) {
    [days[day][i], days[day][to]] = [days[day][to], days[day][i]];
  } else {
    if (!days[day + dir]) return t;
    const [s] = days[day].splice(i, 1);
    if (dir < 0) days[day - 1].push(s);
    else days[day + 1].unshift(s);
  }
  return { ...t, days };
}

export const addDay = (t: Trip): Trip => (t.days.length >= MAX_DAYS ? t : { ...t, days: [...t.days, []] });

/** Son günü siler; yalnızca boşsa ve tek gün değilse. */
export const removeLastDay = (t: Trip): Trip =>
  t.days.length > 1 && t.days[t.days.length - 1].length === 0 ? { ...t, days: t.days.slice(0, -1) } : t;

/** Hazır ya da gezgin rehberinin kopyası. Harcamalar kopyalanmaz: onlar başkasının masrafı. */
export const tripFromGuide = (g: Pick<Guide, "city" | "tier" | "people" | "days" | "title">): Trip => ({
  ...tripFromCity(g.city, 1, g.people, g.tier),
  name: g.title,
  days: g.days.map((d) => d.map(toStop)),
});
