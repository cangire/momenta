// Bütçe hesabı ve plan önerisi. Kural tabanlı; ağ ve yapay zekâ yok.
import { CITIES, cityById } from "@/data/cities";
import { visaFor } from "@/data/visa";
import { convert, type Rates } from "@/lib/money";
import type { City, CostKind, EstimateKind, Place, PlaceKind, Tier, Trip } from "@/lib/types";

export type Costs = Partial<Record<CostKind, number>>;

export const sumCosts = (c: Costs) => Object.values(c).reduce((a, b) => a + b, 0);

/** Şehrin kendi para biriminde tahmin. İki kişiye bir oda; konaklama gün - 1 gece. */
export function estimate(city: City, days: number, people: number, tier: Tier): Record<EstimateKind, number> {
  const e = city.estimate;
  return {
    transport: e.transport[tier] * people,
    lodging: e.lodging[tier] * Math.ceil(people / 2) * Math.max(0, days - 1),
    food: e.food[tier] * people * days,
    local: e.local[tier] * people * days,
    entry: e.entry[tier] * people * days,
  };
}

/** Rehberin plan tutarı: seçilen ulaşım ve konaklama tahminin yerine geçer. Şehri olmayan rehberde tahmin yok: null. */
export function planCosts(trip: Trip): Costs | null {
  const city = cityById(trip.cityId);
  if (!city) return null;
  const c: Costs = estimate(city, trip.days.length, trip.people, trip.tier);
  if (trip.picks.transport) c.transport = trip.picks.transport.amount;
  if (trip.picks.lodging) c.lodging = trip.picks.lodging.amount;
  return c;
}

/** Girilen masraflar türlere göre, gezinin para biriminde. */
export function spentCosts(trip: Trip): Costs {
  const c: Costs = {};
  for (const e of trip.expenses) c[e.kind] = (c[e.kind] ?? 0) + e.amount * e.rate;
  return c;
}

export type Region = "all" | "domestic" | "abroad" | "visaFree";
export const REGION_LABEL: Record<Region, string> = {
  all: "Fark etmez",
  domestic: "Yurt içi",
  abroad: "Yurt dışı",
  visaFree: "Vizesiz",
};

export function inRegion(city: City, r: Region): boolean {
  if (r === "all") return true;
  const visa = visaFor(city);
  if (r === "domestic") return visa === null;
  if (r === "abroad") return visa !== null;
  return visa === null || visa.free;
}

export interface Wish {
  /** Toplam bütçe, TL */
  budget: number;
  days: number;
  people: number;
  region: Region;
  interests: PlaceKind[];
  /** Günde 3 durak (yoksa 2) */
  busy: boolean;
}

export interface Offer {
  city: City;
  tier: Tier;
  fits: boolean;
  /** TL, yüzlüğe yuvarlanmış */
  cost: number;
  stops: Place[];
  matching: number;
  /** Bütçeye sığmıyorsa, sığdığı en uzun süre (en az 2 gün) */
  fitsInDays: number | null;
}

const costTry = (city: City, days: number, people: number, tier: Tier, rates: Rates) =>
  Math.round(convert(sumCosts(estimate(city, days, people, tier)), city.currency, "TRY", rates) / 100) * 100;

/** Önce sevilen türler, boşluk kalırsa diğerleri; sonuç şehir listesindeki sırada (yakın yerler art arda). */
export function chooseStops(city: City, w: Pick<Wish, "days" | "interests" | "busy">): Place[] {
  const n = w.days * (w.busy ? 3 : 2);
  return city.places
    .map((p, i) => ({ p, i, m: w.interests.includes(p.kind) ? 0 : 1 }))
    .sort((a, b) => a.m - b.m || a.i - b.i)
    .slice(0, n)
    .sort((a, b) => a.i - b.i)
    .map((x) => x.p);
}
type Pick<T, K extends keyof T> = { [P in K]: T[P] };

/** Durakları günlere eşit ve sırayla dağıtır. */
export function spread<T>(items: T[], days: number): T[][] {
  const out: T[][] = Array.from({ length: days }, () => []);
  items.forEach((x, i) => out[Math.floor((i * days) / items.length)].push(x));
  return out;
}

/** Uygun şehirler, en iyisi başta. Sığmayanlar sonda ve ekonomik tutarla. */
export function offers(w: Wish, rates: Rates, cities: City[] = CITIES): Offer[] {
  return cities
    .filter((c) => inRegion(c, w.region))
    .map((city) => {
      const best = ([2, 1, 0] as Tier[]).find((t) => costTry(city, w.days, w.people, t, rates) <= w.budget);
      const fits = best !== undefined;
      const tier = best ?? 0;
      const cost = costTry(city, w.days, w.people, tier, rates);
      const stops = chooseStops(city, w);
      const matching = stops.filter((p) => w.interests.includes(p.kind)).length;
      let fitsInDays: number | null = null;
      for (let d = w.days - 1; !fits && d >= 2; d--) {
        if (costTry(city, d, w.people, 0, rates) <= w.budget) {
          fitsInDays = d;
          break;
        }
      }
      const interest = stops.length ? (matching / stops.length) * 4 : 0;
      const score = interest + (fits ? 10 + tier + cost / w.budget : -cost / w.budget);
      return { city, tier, fits, cost, stops, matching, fitsInDays, score };
    })
    .sort((a, b) => b.score - a.score);
}
