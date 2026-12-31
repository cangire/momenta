// Yoruma eklenen GIF / çıkartma (KLIPY) ya da anlık / kesit. Alanlar veritabanında bir kez daha denetlenir
// (comments_attachment tetikleyicisi).

const UUID_RE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const KLIPY_RE = /^https:\/\/static\d*\.klipy\.com\/[A-Za-z0-9/_.-]+$/;

export interface CommentGif {
  kind: "gif" | "sticker";
  slug: string;
  url: string;
  width: number;
  height: number;
}
export type Attachment = { gif: CommentGif | null; memeId: string | null };

const size = (v: unknown) => (typeof v === "number" && v >= 1 && v <= 9999 ? Math.round(v) : 1);

/** Ek yoksa ikisi de null; geçersizse `null` döner. Tek ek olur. */
export function parseAttachment(input: Record<string, unknown>): Attachment | null {
  const { gif, memeId } = input;
  if (gif != null && memeId != null) return null;
  if (memeId != null) return typeof memeId === "string" && UUID_RE.test(memeId) ? { gif: null, memeId } : null;
  if (gif == null) return { gif: null, memeId: null };
  if (typeof gif !== "object") return null;
  const g = gif as Record<string, unknown>;
  if ((g.kind !== "gif" && g.kind !== "sticker") || typeof g.url !== "string" || !KLIPY_RE.test(g.url)) return null;
  return {
    gif: {
      kind: g.kind,
      slug: typeof g.slug === "string" ? g.slug.slice(0, 120) : "",
      url: g.url,
      width: size(g.width),
      height: size(g.height),
    },
    memeId: null,
  };
}
