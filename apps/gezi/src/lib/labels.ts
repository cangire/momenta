import type { CostKind, PlaceKind } from "@/lib/types";

export const PLACE_LABEL: Record<PlaceKind, string> = { sight: "Gez gör", food: "Ye iç", outdoor: "Açık hava" };
export const INTEREST_LABEL: Record<PlaceKind, string> = {
  sight: "Tarih ve müze",
  food: "Yeme içme",
  outdoor: "Doğa ve manzara",
};
export const COST_LABEL: Record<CostKind, string> = {
  transport: "Uçak / otobüs",
  lodging: "Konaklama",
  food: "Yemek",
  local: "Şehir içi ulaşım",
  entry: "Müze ve giriş",
  other: "Diğer",
};
export const COST_KINDS = Object.keys(COST_LABEL) as CostKind[];
export const TIER_LABEL = ["Ekonomik", "Orta", "Rahat"] as const;
