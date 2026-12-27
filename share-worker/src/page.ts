// Paylaşım sayfasının saf kısmı: adres çözümleme, dil seçimi ve HTML. Ağ / Cloudflare API'si yok (Deno ile test edilir).
// Metinler uygulamadaki `share.*` ve `invite.landing` çevirileriyle aynı tutulur
// (apps/mobile/src/locales/{tr,en}/social.ts, account.ts).

import { LOGO_SVG } from "./logo.ts";

export type ShareKind = "user" | "list" | "creation" | "meme" | "group";
export const KINDS: ShareKind[] = ["user", "list", "creation", "meme", "group"];
export type Lang = "tr" | "en";
export type Preview = Record<string, unknown> & { kind: ShareKind };

export interface PageConfig {
  /** Tam web uygulaması (oturum açmış web kullanıcıları ve diğer sayfalar). */
  webUrl: string;
  /** Bu sayfanın kök adresi (og:url). */
  siteUrl: string;
  appStoreUrl?: string | null;
  /** Görseli olmayan paylaşımlar için bağlantı önizleme görseli. */
  fallbackImage: string;
}

const STRINGS = {
  tr: {
    notFound: "Bu bağlantı artık geçerli değil ya da paylaşım gizli.",
    openInApp: "Uygulamada aç",
    openOnWeb: "Web'de aç",
    getApp: "Momenta'yı indir",
    comingSoon: "Momenta yakında App Store'da.",
    tagline: "İzlediğin, oynadığın, okuduğun ve dinlediğin her şey tek yerde.",
    followers: "{n} takipçi",
    libraryCount: "Kütüphanesinde {n} içerik",
    items: "{n} içerik",
    likes: "{n} beğeni",
    by: "{name} paylaştı",
    spoiler: "Spoiler içeriyor",
    landing: "{name} seni Momenta'ya davet ediyor. Katılınca birbirinizi otomatik takip edersiniz.",
    profileTitle: "{name} Momenta'da",
    groupTitle: "{name} grubuna davetlisin",
    groupText: "Ne izleyeceğinize, okuyacağınıza, oynayacağınıza birlikte karar verin.",
    members: "{n} üye",
    joinOnWeb: "Web'de katıl",
    groupNotFound: "Bu davet bağlantısının süresi dolmuş ya da yenilenmiş. Arkadaşından yeni bağlantı iste.",
    afterInstall: "Uygulamayı yeni indirdiysen bu bağlantıya bir kez daha dokun.",
  },
  en: {
    notFound: "This link is no longer valid or the post is private.",
    openInApp: "Open in the app",
    openOnWeb: "Open on the web",
    getApp: "Get Momenta",
    comingSoon: "Momenta is coming to the App Store soon.",
    tagline: "Everything you watch, play, read and listen to, in one place.",
    followers: "{n} followers",
    libraryCount: "{n} titles in their library",
    items: "{n} titles",
    likes: "{n} likes",
    by: "Shared by {name}",
    spoiler: "Contains spoilers",
    landing: "{name} is inviting you to Momenta. You'll follow each other automatically when you join.",
    profileTitle: "{name} on Momenta",
    groupTitle: "You're invited to {name}",
    groupText: "Decide together what to watch, read and play.",
    members: "{n} members",
    joinOnWeb: "Join on the web",
    groupNotFound: "This invite link has expired or was replaced. Ask your friend for a new one.",
    afterInstall: "If you just installed the app, tap this link once more.",
  },
} as const;
type Key = keyof (typeof STRINGS)["tr"];

export function tr(lang: Lang, key: Key, vars: Record<string, string | number> = {}): string {
  return STRINGS[lang][key].replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ""));
}

/** Accept-Language'da İngilizce Türkçeden önce geliyorsa İngilizce, yoksa Türkçe (uygulama da Türkçe öncelikli). */
export function pickLang(header: string | null): Lang {
  const langs = (header ?? "").toLowerCase().split(",").map((p) => p.trim().slice(0, 2));
  const en = langs.indexOf("en");
  const trI = langs.indexOf("tr");
  return en >= 0 && (trI < 0 || en < trI) ? "en" : "tr";
}

/** `/s/<tür>/<kimlik>` → { kind, id }; başka her şey null. */
export function parseSharePath(pathname: string): { kind: ShareKind; id: string } | null {
  const m = pathname.match(/^\/s\/([a-z]+)\/([^/]+)\/?$/);
  if (!m || !KINDS.includes(m[1] as ShareKind)) return null;
  let id: string;
  try {
    id = decodeURIComponent(m[2]);
  } catch {
    return null;
  }
  if (!id || id.length > 100) return null;
  return { kind: m[1] as ShareKind, id };
}

export const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v : null);
const num = (v: unknown) => (typeof v === "number" ? v : 0);
/** Yalnızca https görseller (veritabanındaki adres sayfaya bu kontrol olmadan konmaz). */
const img = (v: unknown) => {
  const s = str(v);
  return s && /^https:\/\/[^\s"'<>]+$/.test(s) ? s : null;
};

/** Bağlantı önizlemesi (og:*) ve sayfa başlığı için özet. */
export function summary(d: Preview | null, lang: Lang): { title: string; description: string; image: string | null } {
  if (!d) return { title: "Momenta", description: tr(lang, "tagline"), image: null };
  switch (d.kind) {
    case "user":
      return {
        title: tr(lang, "profileTitle", { name: str(d.name) ?? "" }),
        description: `${tr(lang, "followers", { n: num(d.followers) })} · ${
          tr(lang, "libraryCount", { n: num(d.library) })
        }`,
        image: img(d.avatarUrl) ?? img((d.covers as unknown[] | undefined)?.[0]),
      };
    case "list": {
      const items = Array.isArray(d.items) ? (d.items as { posterUrl?: unknown }[]) : [];
      return {
        title: str(d.title) ?? "Momenta",
        description: str(d.description)?.slice(0, 200) ??
          `${tr(lang, "by", { name: str(d.owner) ?? "" })} · ${tr(lang, "items", { n: num(d.count) })}`,
        image: img(d.coverUrl) ?? img(items.find((i) => img(i.posterUrl))?.posterUrl),
      };
    }
    case "creation":
      return {
        title: str(d.title) ?? "Momenta",
        description: str(d.description)?.slice(0, 200) ?? tr(lang, "by", { name: str(d.author) ?? "" }),
        image: img(d.coverUrl),
      };
    case "group":
      return {
        title: tr(lang, "groupTitle", { name: str(d.name) ?? "" }),
        description: tr(lang, "groupText"),
        image: null,
      };
    case "meme": {
      const text = [str(d.topText), str(d.bottomText)].filter(Boolean).join(" / ");
      return {
        title: tr(lang, "by", { name: str(d.author) ?? "" }),
        description: d.hasSpoiler ? tr(lang, "spoiler") : text || str(d.mediaTitle) || tr(lang, "tagline"),
        image: d.hasSpoiler ? null : img(d.imageUrl),
      };
    }
  }
}

function body(d: Preview, lang: Lang): string {
  if (d.kind === "group") {
    return `<div class="card">
<h1>${esc(tr(lang, "groupTitle", { name: str(d.name) ?? "" }))}</h1>
<p class="muted">${esc(tr(lang, "members", { n: num(d.count) }))}</p>
<p class="body">${esc(tr(lang, "groupText"))}</p>
</div>`;
  }
  if (d.kind === "user") {
    const covers = (Array.isArray(d.covers) ? d.covers : []).map(img).filter(Boolean) as string[];
    return `<div class="card">
${img(d.avatarUrl) ? `<img class="avatar" src="${esc(img(d.avatarUrl)!)}" alt="">` : ""}
<h1>${esc(str(d.name) ?? "")}</h1>
<p class="muted">@${esc(str(d.username) ?? "")}</p>
<p class="meta">${esc(tr(lang, "followers", { n: num(d.followers) }))} · ${
      esc(tr(lang, "libraryCount", { n: num(d.library) }))
    }</p>
${
      covers.length
        ? `<div class="covers">${
          covers.map((c) => `<img class="cover" src="${esc(c)}" alt="" loading="lazy">`).join("")
        }</div>`
        : ""
    }
</div>`;
  }
  if (d.kind === "list") {
    const items = (Array.isArray(d.items) ? d.items : []) as { title?: unknown; posterUrl?: unknown }[];
    const posters = items.map((i) => img(i.posterUrl)).filter(Boolean) as string[];
    return `<div class="card">
<h1>${esc(str(d.title) ?? "")}</h1>
<p class="muted">${esc(tr(lang, "by", { name: str(d.owner) ?? "" }))} · ${
      esc(tr(lang, "items", { n: num(d.count) }))
    }</p>
${str(d.description) ? `<p class="body">${esc(str(d.description)!)}</p>` : ""}
${
      posters.length
        ? `<div class="covers">${
          posters.map((c) => `<img class="cover" src="${esc(c)}" alt="" loading="lazy">`).join("")
        }</div>`
        : ""
    }
<ol>${items.map((i) => `<li>${esc(str(i.title) ?? "")}</li>`).join("")}</ol>
</div>`;
  }
  if (d.kind === "creation") {
    return `<div class="card">
${img(d.coverUrl) ? `<img class="hero" src="${esc(img(d.coverUrl)!)}" alt="">` : ""}
<h1>${esc(str(d.title) ?? "")}</h1>
<p class="muted">${esc(tr(lang, "by", { name: str(d.author) ?? "" }))} · ${
      esc(tr(lang, "likes", { n: num(d.likes) }))
    }</p>
${str(d.description) ? `<p class="body">${esc(str(d.description)!)}</p>` : ""}
</div>`;
  }
  const text = [str(d.topText), str(d.bottomText)].filter(Boolean).join(" / ");
  const aspect = Math.max(0.6, Math.min(2, num(d.aspect) || 1));
  return `<div class="card">
${
    d.hasSpoiler
      ? `<p class="meta">${esc(tr(lang, "spoiler"))}</p>`
      : img(d.imageUrl)
      ? `<img class="hero meme" style="aspect-ratio:${aspect}" src="${esc(img(d.imageUrl)!)}" alt="">`
      : ""
  }
${text ? `<p class="body">${esc(text)}</p>` : ""}
<p class="muted">${esc(tr(lang, "by", { name: str(d.author) ?? "" }))}${
    str(d.mediaTitle) ? ` · ${esc(str(d.mediaTitle)!)}` : ""
  }</p>
</div>`;
}

const CSS = `*{box-sizing:border-box}html{background:#1A080D;color-scheme:dark}
body{margin:0;background:#1A080D;color:#FBEFEA;font:16px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}
main{max-width:560px;margin:0 auto;padding:24px 16px 40px;display:flex;flex-direction:column;gap:20px}
.brand{display:flex;align-items:center;gap:8px;font-weight:800;font-size:20px}.brand img{width:36px;height:36px;border-radius:8px}
.card{display:flex;flex-direction:column;gap:8px;padding:16px;border-radius:16px;background:#2D131B}
h1{margin:0;font-size:22px;line-height:1.25;font-weight:800;overflow-wrap:anywhere}
p{margin:0}.muted{color:#CFA5A3;font-size:14px}.meta{color:#EBD3CE;font-size:13px}.body{color:#EBD3CE;font-size:15px;overflow-wrap:anywhere}
.avatar{width:72px;height:72px;border-radius:50%;object-fit:cover}
.covers{display:flex;flex-wrap:wrap;gap:6px;margin:4px 0}.cover{width:64px;height:96px;border-radius:8px;object-fit:cover;background:#1A080D}
.hero{width:100%;aspect-ratio:16/9;border-radius:12px;object-fit:cover;background:#1A080D}.hero.meme{object-fit:contain}
ol{margin:0;padding:0;list-style-position:inside;font-size:14px}li{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.actions{display:flex;flex-direction:column;gap:10px}
.btn{display:block;text-align:center;padding:14px;border-radius:999px;font-weight:800;text-decoration:none;color:#FBEFEA;background:#2D131B}
.btn.primary{background:#B93C1A}.tagline{color:#CFA5A3;font-size:13px;text-align:center;margin-top:6px}`;

export function renderPage(
  share: { kind: ShareKind; id: string } | null,
  d: Preview | null,
  opts: { lang: Lang; invite: boolean; config: PageConfig },
): string {
  const { lang, invite, config } = opts;
  const s = summary(d, lang);
  const path = share ? `/s/${share.kind}/${encodeURIComponent(share.id)}` : "/";
  const q = invite ? "?invite=1" : "";
  const deepLink = share ? `momenta://s/${share.kind}/${encodeURIComponent(share.id)}${q}` : null;
  const image = s.image ?? config.fallbackImage;
  const group = share?.kind === "group";
  // Gruba web'den katılma, uygulamanın kendi adresinde (webUrl yalnızca eski paylaşım sayfalarını taşır).
  const web = group ? `${config.siteUrl}/join/${encodeURIComponent(share!.id)}` : config.webUrl + path + q;
  // Uygulama mağazada değilken gruba davet edilen çoğu kişide uygulama yok: web'de katılma öne geçer.
  const webFirst = group && !config.appStoreUrl;
  const usable = d || !group;
  const appButton =
    deepLink && usable
      ? `<a class="btn${webFirst ? "" : " primary"}" href="${esc(deepLink)}">${esc(tr(lang, "openInApp"))}</a>`
      : "";
  const webButton =
    share && usable
      ? `<a class="btn${webFirst ? " primary" : ""}" href="${esc(web)}">${esc(tr(lang, group ? "joinOnWeb" : "openOnWeb"))}</a>`
      : "";

  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(s.title)}</title>
<meta name="description" content="${esc(s.description)}">
<meta property="og:site_name" content="Momenta">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(s.title)}">
<meta property="og:description" content="${esc(s.description)}">
<meta property="og:url" content="${esc(config.siteUrl + path)}">
<meta property="og:image" content="${esc(image)}">
<meta name="twitter:card" content="${s.image ? "summary_large_image" : "summary"}">
<meta name="theme-color" content="#1A080D">
<link rel="icon" href="${esc(config.webUrl)}/favicon.ico">
<style>${CSS}</style>
</head>
<body>
<main>
<div class="brand"><img src="data:image/svg+xml,${encodeURIComponent(LOGO_SVG)}" alt="">Momenta</div>
${invite && d?.kind === "user" ? `<p class="body">${esc(tr(lang, "landing", { name: str(d.name) ?? "" }))}</p>` : ""}
${d ? body(d, lang) : `<p class="muted">${esc(tr(lang, group ? "groupNotFound" : "notFound"))}</p>`}
<div class="actions">
${(webFirst ? [webButton, appButton] : [appButton, webButton]).filter(Boolean).join("\n")}
${
    config.appStoreUrl
      ? `<a class="btn" href="${esc(config.appStoreUrl)}">${esc(tr(lang, "getApp"))}</a>`
      : `<p class="tagline">${esc(tr(lang, "comingSoon"))}</p>`
  }
${group && d && config.appStoreUrl ? `<p class="tagline">${esc(tr(lang, "afterInstall"))}</p>` : ""}
<p class="tagline">${esc(tr(lang, "tagline"))}</p>
</div>
</main>
</body>
</html>`;
}
