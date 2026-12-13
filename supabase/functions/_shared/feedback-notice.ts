// Yapay zekâ durdurulduğunda (bütçe kesmesi ya da elle) geri bildirim değerlendirilmeden yöneticilere düz bildirim.

const KIND_TR: Record<string, string> = {
  bug: "Hata",
  suggestion: "Öneri",
  complaint: "Şikâyet",
  praise: "Teşekkür",
  question: "Soru",
  other: "Diğer",
};

/** Yöneticiye gidecek bildirimin başlığı ve gövdesi (kullanıcının seçtiği tür ve metnin başı). */
export function pausedNotice(kind: string, body: string): { title: string; body: string } {
  const label = KIND_TR[kind] ?? "Geri bildirim";
  const text = String(body ?? "")
    .replace(/\s+/g, " ")
    .trim();
  return {
    title: `${label} · yapay zekâ kapalı, değerlendirilmedi`,
    body: (text || "(boş)").slice(0, 180),
  };
}
