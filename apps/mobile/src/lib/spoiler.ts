import { supabase } from "@/lib/supabase";

/**
 * Yorum metninde spoiler olabilecek ifadeler (Türkçe / İngilizce). Kesin değil: spoiler kararı kullanıcının; yalnızca
 * işaretlemediyse "spoiler içeriyor olabilir" diye uyarırız.
 */
const SPOILER_RE =
  /\b(sonunda|sonu\s|son\s?bölüm|finalde|finali|final\s?sahne|öl[üu]yor|öld[üu]|öldür|ölüm[üu]|katil|aslında\s.+\s(çıkıyor|imiş|mış|miş)|ihanet|ortaya\sçık|twist|ending|the\send|dies|died|killed|killer|turns\sout|reveal)/i;

/** Yedek: yapay zekâ kontrolü yanıt veremezse kelimelere bakılır. */
export function looksLikeSpoiler(text: string): boolean {
  return SPOILER_RE.test(text);
}

/**
 * Yapay zekâ ile spoiler kontrolü (spoiler-check): eserin adını da bilerek metnin olay örgüsünü açık edip etmediğine
 * bakar. "unknown": yanıt alınamadı (o zaman kelime kontrolüne düşülür).
 */
export async function checkSpoiler(
  text: string,
  title: string | undefined,
): Promise<{ spoiler: boolean; reason: string; unknown?: boolean }> {
  const { data, error } = await supabase.functions.invoke<{ spoiler: boolean; reason: string; unknown?: boolean }>(
    "spoiler-check",
    { body: { text, title: title ?? "" } },
  );
  if (error || !data) return { spoiler: looksLikeSpoiler(text), reason: "", unknown: true };
  return data.unknown ? { ...data, spoiler: looksLikeSpoiler(text) } : data;
}
