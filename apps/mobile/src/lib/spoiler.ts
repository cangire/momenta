/**
 * Yorum metninde spoiler olabilecek ifadeler (Türkçe / İngilizce). Kesin değil: spoiler kararı kullanıcının; yalnızca
 * işaretlemediyse "spoiler içeriyor olabilir" diye uyarırız.
 */
const SPOILER_RE =
  /\b(sonunda|sonu\s|son\s?bölüm|finalde|finali|final\s?sahne|öl[üu]yor|öld[üu]|öldür|ölüm[üu]|katil|aslında\s.+\s(çıkıyor|imiş|mış|miş)|ihanet|ortaya\sçık|twist|ending|the\send|dies|died|killed|killer|turns\sout|reveal)/i;

export function looksLikeSpoiler(text: string): boolean {
  return SPOILER_RE.test(text);
}
