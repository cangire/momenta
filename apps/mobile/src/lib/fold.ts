import { dateLocale } from "@/lib/i18n";

/** Arama için sadeleştir: küçük harf, aksansız; "ı" ile "i" aynı sayılır ("Işıl" ararken "isil" de bulur). */
export const fold = (s: string) =>
  s
    .toLocaleLowerCase(dateLocale())
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ı/g, "i");
