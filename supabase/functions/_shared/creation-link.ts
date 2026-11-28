// Eser bağlantı kuralı. packages/shared/src/index.ts'teki creationLinkError ile aynı tutulmalı.

/** Eser türüne göre zorunlu bağlantı (boş ve sahte paylaşımlar dolmasın): döner hata metni ya da null. */
export function creationLinkError(kind: string, url: string): string | null {
  const u = url.trim();
  if (!u) return CREATION_LINK_REQUIRED[kind] ?? "Bir bağlantı ekle.";
  let host: string;
  try {
    const parsed = new URL(u);
    if (parsed.protocol !== "https:") return "Bağlantı https:// ile başlamalı.";
    host = parsed.hostname.toLowerCase().replace(/^www\.|^m\./, "");
  } catch {
    return "Bağlantı geçersiz.";
  }
  if (!host.includes(".") || /^[\d.]+$/.test(host)) return "Bağlantı geçersiz.";
  const is = (...domains: string[]) => domains.some((d) => host === d || host.endsWith(`.${d}`));
  const video = is("youtube.com", "youtu.be", "vimeo.com");
  switch (kind) {
    case "film":
    case "series":
    case "animation":
      return video ? null : "Fragman ya da video için YouTube veya Vimeo bağlantısı ekle.";
    case "game":
      return video || is("steampowered.com", "itch.io")
        ? null
        : "Steam (ya da itch.io) sayfası veya YouTube / Vimeo fragmanı ekle.";
    case "music":
      return is("youtube.com", "youtu.be", "spotify.com", "spotify.link")
        ? null
        : "YouTube ya da Spotify bağlantısı ekle.";
    default:
      return null;
  }
}

const CREATION_LINK_REQUIRED: Record<string, string> = {
  article: "Makalenin yayımlandığı yerin (dergi, blog) ya da doğrudan okuma bağlantısını ekle.",
  book: "Kitabın satıldığı ya da okunabildiği yerin bağlantısını ekle.",
  film: "Fragman ya da video için YouTube veya Vimeo bağlantısı ekle.",
  series: "Fragman ya da bölümler için YouTube veya Vimeo bağlantısı ekle.",
  animation: "YouTube ya da Vimeo bağlantısı ekle.",
  game: "Steam (ya da itch.io) sayfası veya YouTube / Vimeo fragmanı ekle.",
  music: "YouTube ya da Spotify bağlantısı ekle.",
};
