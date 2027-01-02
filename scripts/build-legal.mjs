// Yasal metinlerin web sürümü: apps/mobile/src/constants/legal.json → legal-site/{privacy,terms,kvkk}.html
// Uygulamadaki metinlerle aynı kaynak. Çıkan klasör herhangi bir statik barındırmaya (Netlify, Cloudflare Pages,
// GitHub Pages…) yüklenebilir; App Store Connect'e gizlilik politikası adresi olarak privacy.html girilir.
// Çalıştır: node scripts/build-legal.mjs
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const legal = JSON.parse(readFileSync(join(root, "apps/mobile/src/constants/legal.json"), "utf8"));
const out = join(root, "legal-site");
mkdirSync(out, { recursive: true });

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const fill = (s) => s.replaceAll("{contact}", legal.contact).replaceAll("{controller}", legal.controller);
const linkify = (s) => esc(s).replace(/(https:\/\/[^\s)]+)/g, '<a href="$1">$1</a>');
const ids = ["privacy", "terms", "kvkk", "delete"];

for (const id of ids) {
  const doc = legal.docs[id];
  const nav = ids
    .filter((x) => x !== id)
    .map((x) => `<a href="${x}.html">${esc(legal.docs[x].title)}</a>`)
    .join(" · ");
  const body = doc.sections
    .map((s) => `<h2>${esc(s.h)}</h2>\n${s.p.map((p) => `<p>${linkify(fill(p))}</p>`).join("\n")}`)
    .join("\n");
  const html = `<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(doc.title)} · Momenta</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; max-width: 720px;
         margin: 0 auto; padding: 32px 20px 64px; line-height: 1.6; color: #1f1f27; }
  h1 { margin-bottom: 4px; } h2 { margin-top: 28px; font-size: 1.15rem; }
  .muted { color: #71717a; font-size: 0.9rem; } a { color: #7a4b00; }
</style>
</head>
<body>
<p class="muted">Momenta</p>
<h1>${esc(doc.title)}</h1>
<p class="muted">Son güncelleme: ${esc(legal.updated)}</p>
${body}
<p class="muted" style="margin-top:40px">${nav}</p>
</body>
</html>
`;
  writeFileSync(join(out, `${id}.html`), html);
}
writeFileSync(
  join(out, "index.html"),
  `<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0; url=privacy.html"><title>Momenta</title>`,
);
console.log(`Yazıldı: ${ids.map((i) => `legal-site/${i}.html`).join(", ")}`);
