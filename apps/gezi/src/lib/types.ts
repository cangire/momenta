export type PlaceKind = "food" | "sight" | "outdoor";
export type CostKind = "transport" | "lodging" | "food" | "local" | "entry" | "other";
export type EstimateKind = Exclude<CostKind, "other">;
export type Currency = "TRY" | "EUR" | "USD" | "GBP" | "CZK" | "HUF";
/** 0 ekonomik, 1 orta, 2 rahat */
export type Tier = 0 | 1 | 2;

export interface Place {
  name: string;
  kind: PlaceKind;
  note: string;
}

export interface City {
  id: string;
  name: string;
  country: string;
  currency: Currency;
  days: number;
  tagline: string;
  estimate: Record<EstimateKind, [number, number, number]>;
  places: Place[];
}

export interface Stop extends Place {
  id: string;
  done: boolean;
}

/** Seçilen ulaşım ya da konaklama; tutar bütün grup ve bütün gezi içindir (gezinin para biriminde). */
export interface Pick {
  title: string;
  amount: number;
}
export type PickKind = "transport" | "lodging";

export interface Expense {
  id: string;
  kind: CostKind;
  title: string;
  amount: number;
  currency: Currency;
  /** Girildiği günkü kur: 1 birim masraf parası = kaç birim gezi parası. Sonradan yeniden hesaplanmaz. */
  rate: number;
  /** YYYY-AA-GG (cihazın günü) */
  date: string;
}

export interface Trip {
  id: string;
  name: string;
  cityId: string | null;
  currency: Currency;
  people: number;
  tier: Tier;
  days: Stop[][];
  picks: Partial<Record<PickKind, Pick>>;
  expenses: Expense[];
}
