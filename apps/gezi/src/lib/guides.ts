// Gezilebilen rehberler: hazır (üç bütçe seviyesi) ve gezginlerin paylaştıkları. Filtre ve fiyat aralığı hesabı.
import { CITIES, cityById } from "@/data/cities";
import { SAMPLE_GUIDES, type GuideRow } from "@/data/sample-guides";
import { TIER_LABEL } from "@/lib/labels";
import { convert, type Rates } from "@/lib/money";
import { chooseStops, estimate, spread, sumCosts, type Costs } from "@/lib/plan";
import type { City, Place, PlaceKind, Tier } from "@/lib/types";

export interface Guide {
  id: string;
  city: City;
  title: string;
  /** Gezginin kullanıcı adı; hazır rehberde null (tutar o zaman tahmindir, harcama değil) */
  by: string | null;
  sample: boolean;
  month: string | null;
  people: number;
  tier: Tier;
  days: Place[][];
  /** Bütün grup için, şehrin para biriminde */
  costs: Costs;
}

const TIERS: Tier[] = [0, 1, 2];
const EVERYTHING: PlaceKind[] = ["sight", "food", "outdoor"];

const readyGuide = (city: City, tier: Tier): Guide => ({
  id: `hazir-${city.id}-${tier}`,
  city,
  title: `${city.name}, ${TIER_LABEL[tier].toLocaleLowerCase("tr")} gezi`,
  by: null,
  sample: false,
  month: null,
  people: 2,
  tier,
  days: spread(chooseStops(city, { days: city.days, interests: EVERYTHING, busy: true }), city.days),
  costs: estimate(city, city.days, 2, tier),
});

/** Gerçekçilik kontrolü (docs/gezi-plan.md, 6. bölüm). Geçmeyen gezgin rehberi listelenmez. */
export function isRealistic(g: Pick<Guide, "city" | "days" | "people" | "costs">): boolean {
  const n = g.days.length;
  const names = g.days.flat().map((p) => p.name);
  const total = sumCosts(g.costs);
  return (
    n > 0 &&
    g.days.every((d) => d.length >= 1 && d.length <= 6) &&
    new Set(names).size === names.length &&
    !!g.costs.transport &&
    !!g.costs.food &&
    (n === 1 || !!g.costs.lodging) &&
    total >= sumCosts(estimate(g.city, n, g.people, 0)) * 0.6 &&
    total <= sumCosts(estimate(g.city, n, g.people, 2)) * 1.5
  );
}

function nearestTier(city: City, days: number, people: number, total: number): Tier {
  const gap = (t: Tier) => Math.abs(sumCosts(estimate(city, days, people, t)) - total);
  return TIERS.reduce((a, b) => (gap(b) < gap(a) ? b : a));
}

export function guideFromRow(r: GuideRow): Guide | null {
  const city = cityById(r.city);
  if (!city) return null;
  const days = r.days.map((d) => d.map((i) => city.places[i]));
  if (days.flat().some((p) => !p)) return null;
  const g = { city, days, people: r.people, costs: r.spent };
  if (!isRealistic(g)) return null;
  return {
    ...g,
    id: `gezgin-${r.city}-${r.by}`,
    title: r.title,
    by: r.by,
    sample: true,
    month: r.month,
    tier: nearestTier(city, days.length, r.people, sumCosts(r.spent)),
  };
}

const ready = CITIES.flatMap((c) => TIERS.map((t) => readyGuide(c, t)));

/** Örnek gezginler yalnızca geliştirme sürümünde. */
export function allGuides(withSamples: boolean = __DEV__): Guide[] {
  const shared = withSamples ? SAMPLE_GUIDES.map(guideFromRow).filter((g) => g !== null) : [];
  return [...shared, ...ready];
}

/** Kişi başı toplam, bugünkü kurla TL. Karşılaştırma için hepsi aynı birimde. */
export const perPersonTry = (g: Guide, r: Rates) => convert(sumCosts(g.costs) / g.people, g.city.currency, "TRY", r);

export interface Band {
  label: string;
  min: number;
  max: number;
}
export const BANDS: Band[] = [
  { label: "Hepsi", min: 0, max: Infinity },
  { label: "20.000 ₺ altı", min: 0, max: 20000 },
  { label: "20.000 - 40.000 ₺", min: 20000, max: 40000 },
  { label: "40.000 - 70.000 ₺", min: 40000, max: 70000 },
  { label: "70.000 ₺ üstü", min: 70000, max: Infinity },
];
export const LENGTHS = [
  { label: "Hepsi", min: 1, max: Infinity },
  { label: "1-2 gün", min: 1, max: 2 },
  { label: "3-4 gün", min: 3, max: 4 },
  { label: "5 gün ve üstü", min: 5, max: Infinity },
];

export interface GuideFilter {
  cityId: string | null;
  band: number;
  length: number;
}

export interface PriceRange {
  /** Gezginlerin harcaması mı, bizim tahminimiz mi */
  from: "travellers" | "estimate";
  /** Aralıkta örnek gezgin var mı */
  sample: boolean;
  count: number;
  low: number;
  middle: number;
  high: number;
}

const MIN_TRAVELLERS = 3;

function rangeOf(list: Guide[], rates: Rates): PriceRange | null {
  const shared = list.filter((g) => g.by !== null);
  const useShared = shared.length >= MIN_TRAVELLERS;
  const v = (useShared ? shared : list.filter((g) => g.by === null))
    .map((g) => perPersonTry(g, rates))
    .sort((a, b) => a - b);
  if (!v.length) return null;
  const m = v.length >> 1;
  return {
    from: useShared ? "travellers" : "estimate",
    sample: useShared && shared.some((g) => g.sample),
    count: v.length,
    low: v[0],
    middle: v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2,
    high: v[v.length - 1],
  };
}

/**
 * Süzülmüş liste: önce gezginler, sonra hazırlar; her grup ucuzdan pahalıya. Fiyat aralığı şehir seçiliyken verilir ve
 * fiyat süzgecinden etkilenmez (yoksa aralık yalnızca seçilen süzgeci tekrar ederdi).
 */
export function browse(
  f: GuideFilter,
  rates: Rates,
  guides: Guide[] = allGuides(),
): { list: Guide[]; range: PriceRange | null } {
  const len = LENGTHS[f.length];
  const band = BANDS[f.band];
  const inCity = guides.filter(
    (g) => (!f.cityId || g.city.id === f.cityId) && g.days.length >= len.min && g.days.length <= len.max,
  );
  const list = inCity
    .map((g) => ({ g, p: perPersonTry(g, rates) }))
    .filter(({ p }) => p >= band.min && p < band.max)
    .sort((a, b) => Number(a.g.by === null) - Number(b.g.by === null) || a.p - b.p)
    .map((x) => x.g);
  return { list, range: f.cityId ? rangeOf(inCity, rates) : null };
}
