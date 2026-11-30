import raw from "@/constants/legal.json";

export type LegalDocId = "privacy" | "terms" | "kvkk";

interface LegalDoc {
  title: string;
  sections: { h: string; p: string[] }[];
}

export const LEGAL = raw as {
  updated: string;
  contact: string;
  controller: string;
  docs: Record<LegalDocId, LegalDoc>;
};

/** {contact} / {controller} yer tutucuları doldurulmuş belge. */
export function legalDoc(id: LegalDocId): LegalDoc {
  const fill = (s: string) => s.replaceAll("{contact}", LEGAL.contact).replaceAll("{controller}", LEGAL.controller);
  const d = LEGAL.docs[id];
  return { title: d.title, sections: d.sections.map((s) => ({ h: s.h, p: s.p.map(fill) })) };
}

/** Uygulama içindeki yasal metin ekranının adresi. */
export const legalHref = (doc: LegalDocId) => ({ pathname: "/legal" as const, params: { doc } });
