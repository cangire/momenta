// Eser bağlantı kuralı. packages/shared/src/index.ts'teki creationLinkError ile aynı tutulmalı.

import { lang as currentLang, type Lang } from "./i18n.ts";

/** Eser türüne göre zorunlu bağlantı (boş ve sahte paylaşımlar dolmasın): döner hata metni ya da null. */
export function creationLinkError(kind: string, url: string, lang: Lang = currentLang()): string | null {
  const m = CREATION_LINK_MESSAGES[lang];
  const u = url.trim();
  if (!u) return m.required[kind] ?? m.addLink;
  let host: string;
  try {
    const parsed = new URL(u);
    if (parsed.protocol !== "https:") return m.https;
    host = parsed.hostname.toLowerCase().replace(/^www\.|^m\./, "");
  } catch {
    return m.invalid;
  }
  if (!host.includes(".") || /^[\d.]+$/.test(host)) return m.invalid;
  const is = (...domains: string[]) => domains.some((d) => host === d || host.endsWith(`.${d}`));
  const video = is("youtube.com", "youtu.be", "vimeo.com");
  switch (kind) {
    case "film":
    case "series":
    case "animation":
      return video ? null : m.required.film;
    case "game":
      return video || is("steampowered.com", "itch.io") ? null : m.required.game;
    case "music":
      return is("youtube.com", "youtu.be", "spotify.com", "spotify.link") ? null : m.required.music;
    default:
      return null;
  }
}

const CREATION_LINK_MESSAGES: Record<
  Lang,
  { addLink: string; https: string; invalid: string; required: Record<string, string> }
> = {
  tr: {
    addLink: "Bir bağlantı ekle.",
    https: "Bağlantı https:// ile başlamalı.",
    invalid: "Bağlantı geçersiz.",
    required: {
      article: "Makalenin bağlantısını (dergi, blog) ekle ya da metnini yaz.",
      book: "Kitabın satıldığı ya da okunabildiği yerin bağlantısını ekle.",
      film: "Fragman ya da video için YouTube veya Vimeo bağlantısı ekle.",
      series: "Fragman ya da bölümler için YouTube veya Vimeo bağlantısı ekle.",
      animation: "YouTube ya da Vimeo bağlantısı ekle.",
      game: "Steam (ya da itch.io) sayfası veya YouTube / Vimeo fragmanı ekle.",
      music: "YouTube ya da Spotify bağlantısı ekle.",
    },
  },
  en: {
    addLink: "Add a link.",
    https: "The link must start with https://.",
    invalid: "The link is invalid.",
    required: {
      article: "Add a link to the article (journal, blog) or write its text.",
      book: "Add a link to where the book is sold or can be read.",
      film: "Add a YouTube or Vimeo link for the trailer or video.",
      series: "Add a YouTube or Vimeo link for the trailer or episodes.",
      animation: "Add a YouTube or Vimeo link.",
      game: "Add a Steam (or itch.io) page or a YouTube / Vimeo trailer.",
      music: "Add a YouTube or Spotify link.",
    },
  },
};
