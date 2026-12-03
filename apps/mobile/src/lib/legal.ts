import raw from "@/constants/legal.json";
import { getLocale } from "@/lib/i18n";

export const LEGAL_DOCS = ["privacy", "terms", "kvkk", "delete"] as const;
export type LegalDocId = (typeof LEGAL_DOCS)[number];

interface LegalDoc {
  title: string;
  sections: { h: string; p: string[] }[];
}

interface LegalData {
  updated: string;
  contact: string;
  controller: string;
  docs: Record<LegalDocId, LegalDoc>;
}

/** Türkçe metinler kökte, İngilizceleri `en` dalında (aynı şekil). */
const ALL = raw as LegalData & { en: LegalData };

/** Seçili dildeki yasal metinler. */
export function legalData(): LegalData {
  return getLocale() === "en" ? ALL.en : ALL;
}

/** {contact} / {controller} yer tutucuları doldurulmuş belge. */
export function legalDoc(id: LegalDocId): LegalDoc {
  const data = legalData();
  const fill = (s: string) => s.replaceAll("{contact}", data.contact).replaceAll("{controller}", data.controller);
  const d = data.docs[id];
  return { title: d.title, sections: d.sections.map((s) => ({ h: s.h, p: s.p.map(fill) })) };
}

/** Uygulama içindeki yasal metin ekranının adresi. */
export const legalHref = (doc: LegalDocId) => ({ pathname: "/legal" as const, params: { doc } });
