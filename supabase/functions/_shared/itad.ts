// IsThereAnyDeal: mağazalar arası oyun fiyatları (Steam, Epic, GOG, Humble, Fanatical…) ve en düşük fiyat geçmişi.
// Anahtar: ITAD_API_KEY (Supabase secret). Belge: https://docs.isthereanydeal.com
import { providerAlert } from "./provider-alert.ts";

const BASE = "https://api.isthereanydeal.com";
export const ITAD_COUNTRY = "TR";

const key = () => Deno.env.get("ITAD_API_KEY") ?? "";
export const itadEnabled = () => key() !== "";

interface Money {
  amount: number;
  amountInt: number;
  currency: string;
}

export interface StorePrice {
  shop: string;
  /** Kuruş / sent cinsinden. */
  priceCents: number;
  regularCents: number;
  cut: number;
  currency: string;
  url: string;
  /** Bu mağazadaki en düşük fiyatı mı. */
  storeLow: boolean;
}

export interface GamePrices {
  deals: StorePrice[];
  /** Tüm zamanların en düşük fiyatı (herhangi bir mağazada). */
  lowCents: number | null;
  lowCurrency: string | null;
}

/** "GamesPlanet UK" → "GamesPlanet" (sonda bölge kodu). */
export const baseShop = (name: string) => name.replace(/\s+(UK|US|DE|FR|EU|PL|CA|AU|TR)$/i, "").trim();

/** ITAD oyun kimliği: önce Steam appid ile, yoksa ada göre. Bulunamazsa null. */
export async function itadLookup(opts: { appid?: number | null; title?: string | null }): Promise<string | null> {
  if (!itadEnabled()) return null;
  const q = new URLSearchParams({ key: key() });
  if (opts.appid) q.set("appid", String(opts.appid));
  else if (opts.title) q.set("title", opts.title);
  else return null;
  const res = await fetch(`${BASE}/games/lookup/v1?${q}`);
  await providerAlert("itad", res);
  if (!res.ok) {
    console.warn("ITAD lookup", res.status, await res.text().catch(() => ""));
    return null;
  }
  const data = (await res.json()) as { found?: boolean; game?: { id: string } };
  return data.found && data.game?.id ? data.game.id : null;
}

/** En fazla 200 oyunun mağaza fiyatları (ucuzdan pahalıya). */
export async function itadPrices(ids: string[], country = ITAD_COUNTRY): Promise<Map<string, GamePrices>> {
  const out = new Map<string, GamePrices>();
  if (!itadEnabled() || ids.length === 0) return out;
  for (let i = 0; i < ids.length; i += 200) {
    const q = new URLSearchParams({ key: key(), country });
    const res = await fetch(`${BASE}/games/prices/v3?${q}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(ids.slice(i, i + 200)),
    });
    await providerAlert("itad", res);
    if (!res.ok) {
      console.warn("ITAD prices", res.status, await res.text().catch(() => ""));
      continue;
    }
    const rows = (await res.json()) as {
      id: string;
      historyLow?: { all?: Money | null; y1?: Money | null } | null;
      deals?: {
        shop: { name: string };
        price: Money;
        regular: Money;
        cut: number;
        url: string;
        storeLow?: Money | null;
      }[];
    }[];
    for (const r of rows) {
      const deals = (r.deals ?? [])
        .map((d) => ({
          shop: d.shop.name,
          priceCents: d.price.amountInt,
          regularCents: d.regular.amountInt,
          cut: d.cut,
          currency: d.price.currency,
          url: d.url,
          storeLow: !!d.storeLow && d.price.amountInt <= d.storeLow.amountInt,
        }))
        .sort((a, b) => a.priceCents - b.priceCents);
      // Aynı mağazanın bölge sürümleri (GamesPlanet UK / DE / FR / US): yalnızca en ucuzu, bölgesiz adla.
      const seen = new Set<string>();
      const unique = deals
        .map((d) => ({ ...d, shop: baseShop(d.shop) }))
        .filter((d) => (seen.has(d.shop) ? false : (seen.add(d.shop), true)));
      out.set(r.id, {
        deals: unique,
        // Son bir yılın en düşüğü: eski kur dönemlerinin (ör. eski TL fiyatları) yanıltıcı düşükleri karışmasın.
        lowCents: (r.historyLow?.y1 ?? r.historyLow?.all)?.amountInt ?? null,
        lowCurrency: (r.historyLow?.y1 ?? r.historyLow?.all)?.currency ?? null,
      });
    }
  }
  return out;
}

/**
 * Oyun sayfası için: Türkiye fiyatları (çoğunlukla yalnızca Steam) + Türkiye'de listelenmeyen mağazaların küresel
 * (USD) fiyatları. Önce yerel mağazalar, sonra diğerleri; her grup ucuzdan pahalıya.
 */
/** Detay sayfası: kullanıcının bölgesindeki fiyatlar + bölgede olmayan mağazalar için ABD fiyatları. */
export async function itadPricesForPage(id: string, country = ITAD_COUNTRY): Promise<GamePrices | null> {
  const [tr, us] = await Promise.all([
    itadPrices([id], country),
    country === "US" ? Promise.resolve(new Map<string, GamePrices>()) : itadPrices([id], "US"),
  ]);
  const local = tr.get(id);
  const global = us.get(id);
  if (!local && !global) return null;
  const localShops = new Set((local?.deals ?? []).map((d) => d.shop));
  return {
    deals: [...(local?.deals ?? []), ...(global?.deals ?? []).filter((d) => !localShops.has(d.shop))],
    lowCents: local?.lowCents ?? global?.lowCents ?? null,
    lowCurrency: local?.lowCents != null ? local.lowCurrency : (global?.lowCurrency ?? null),
  };
}
