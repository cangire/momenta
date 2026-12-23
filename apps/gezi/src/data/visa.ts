// Kaynak: Dışişleri Bakanlığı, 2026-12-23'te okundu. Ayda bir elle kontrol edilir; değişince CHECKED_AT güncellenir.
import type { City } from "@/lib/types";

export const VISA_URL = "https://www.mfa.gov.tr/turk-vatandaslarinin-tabi-oldugu-vize-uygulamalari.tr.mfa";
export const VISA_CHECKED_AT = "23 Aralık 2026";

export interface Visa {
  /** Umuma mahsus (bordo) pasaportla vizesiz */
  free: boolean;
  short: string;
  detail: string;
}

const REQUIRED: Visa = {
  free: false,
  short: "Vize gerekir",
  detail:
    "Bordo pasaporta vize gerekir. Yeşil pasaporta kısa turistik gezide gerekmez. On yıldan eski pasaportla vize başvurusu kabul edilmiyor.",
};
const FREE: Record<string, Visa> = {
  Gürcistan: {
    free: true,
    short: "Vizesiz, sigorta zorunlu",
    detail:
      "Vizesiz, yeni tip kimlik kartıyla da girilir. Bordo pasaport ya da kimlikle gidenlere bütün geziyi kapsayan seyahat sigortası zorunlu.",
  },
  Azerbaycan: {
    free: true,
    short: "Vizesiz",
    detail: "Vizesiz, 90 güne kadar. Türkiye’den doğrudan gidersen turistik gezide kimlik kartı da yeter.",
  },
  "Bosna-Hersek": { free: true, short: "Vizesiz", detail: "Vizesiz, 180 gün içinde 90 güne kadar." },
  Sırbistan: { free: true, short: "Vizesiz", detail: "Vizesiz, 180 gün içinde 90 güne kadar." },
  "Kuzey Makedonya": { free: true, short: "Vizesiz", detail: "Vizesiz, 90 güne kadar." },
};

/** Yurt içinde null. Listede olmayan ülke "vize gerekir" sayılır (yanlışlıkla vizesiz demektense). */
export const visaFor = (c: City): Visa | null => (c.country === "Türkiye" ? null : (FREE[c.country] ?? REQUIRED));
