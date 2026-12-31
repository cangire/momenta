// Asistan kedisi Deniz'in görselleri. Çizim burada; değişince: node scripts/deniz-kedi.mjs
// Katmanlar aynı tuvalde üst üste gelir (components/deniz-cat.tsx): kuyruk, gövde, baş (açık / kapalı / sevinçli / yalayan), şapka; jestlerde
// pati, tırmık izi ve mısır kutusu.
// Kullanılan tarayıcı: kurulu Chrome ya da E2E_CHROME.
import { chromium } from "playwright-core";

const OUT = "apps/mobile/assets/images/deniz";
/** Tuval: zemin çizgisi y=0; kuyruğun kökü (30,-17), omuz (-25,-32) ve boyun (0,-46) deniz-cat'teki *_ORIGIN ile aynı. */
const VIEW = [-73, -142, 146, 146];
const PX = 384;
const FUR = "#F2A33A",
  DARK = "#C9741A",
  BELLY = "#FFE9C7",
  EAR = "#F7B9A5",
  NOSE = "#B4483B",
  LINE = "#4A2A0C",
  EYE = "#2B1A0B";
const st = (w = 2.4) => `stroke="${LINE}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"`;

const tail = `<path d="M30-10C62-6 70-28 58-44 53-51 45-46 49-39 56-26 46-20 28-24Z" fill="${FUR}" ${st()}/>
<path d="M57-43q-6-8-9-1" stroke="${DARK}" stroke-width="5" fill="none" stroke-linecap="round"/>`;
const body = `<path d="M-32 0C-40-30-26-66 0-66S40-30 32 0Z" fill="${FUR}" ${st()}/><path d="M-15 0C-20-24-12-46 0-46S20-24 15 0Z" fill="${BELLY}"/>
<path d="M-36-22l10 1M-37-13l10 0M36-22l-10 1M37-13l-10 0" stroke="${DARK}" stroke-width="4" stroke-linecap="round"/>
<path d="M-22 0c-2-12 18-12 18 0ZM4 0c0-12 20-12 18 0Z" fill="${BELLY}" ${st()}/>`;

/** Omuzdan sola uzanan pati; uygulama omuzdan döndürür. Omuz ucu çizgisiz: gövdeden çıkıyor gibi durur. */
const paw = `<path d="M-25-41.500C-32-42.500-40-42-47-41.500A9.500 9.500 0 0 0-47-22.500C-40-22-32-22-25-23C-18-25-17-38-25-41.500Z" fill="${FUR}"/>
<path d="M-46.500-41.600C-41-37-41-27-46.500-22.500A9.500 9.500 0 0 1-46.500-41.600Z" fill="${BELLY}"/>
<path d="M-31-42.500C-36-42.400-42-42-47-41.500A9.500 9.500 0 0 0-47-22.500C-43-22.200-39-22-35-22" fill="none" ${st()}/>
<path d="M-56-35l4.500.8M-56-29.200l4.500-.6" fill="none" ${st(1.7)}/>`;
const marks = `<path d="M-64-52q-6 16-1 32M-55-54q-6 17-1 35M-46-52q-6 16-1 32" fill="none" stroke="${DARK}" stroke-width="3" stroke-linecap="round"/>`;
const popcorn = `<path d="M-70-20h20l-3 20h-14Z" fill="#fff" stroke="#8E1B22" stroke-width="2" stroke-linejoin="round"/><path d="M-66.500-19h4l.8 18h-3Z M-57.500-19h4l-1.800 18h-3Z" fill="#D93A3F"/>
${[
  [-67, -22],
  [-60, -25],
  [-53, -22],
  [-63, -21],
  [-57, -21],
]
  .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4.300" fill="#FFF1C2" stroke="#C99A3B" stroke-width="1.400"/>`)
  .join("")}`;

const ear = (
  s,
) => `<path d="M${s * 38}-12C${s * 42}-32 ${s * 41}-46 ${s * 37}-50 ${s * 28}-49 ${s * 16}-40 ${s * 10}-32Z" fill="${FUR}" ${st()}/>
<path d="M${s * 33}-24C${s * 35}-35 ${s * 35}-40 ${s * 33}-42 ${s * 27}-40 ${s * 21}-35 ${s * 18}-31Z" fill="${EAR}"/>`;
const EYES = {
  open: [-17, 17]
    .map(
      (x) =>
        `<ellipse cx="${x}" cy="1" rx="6.6" ry="8" fill="${EYE}"/><circle cx="${x + 2.3}" cy="-2.6" r="2.5" fill="#fff"/>`,
    )
    .join(""),
  closed: `<path d="M-23 3q7 6 14 0M9 3q7 6 14 0" fill="none" ${st(3)}/>`,
  happy: `<path d="M-24 5q8-10 15 0M9 5q8-10 15 0" fill="none" ${st(3.2)}/>`,
};
EYES.lick = EYES.closed;
const TONGUE = `<path d="M-8 19q8 5 16 0" fill="none" ${st(2)}/><path d="M-5 20.500q5 2 10 0v7a5 5 0 0 1-10 0Z" fill="#F28B82" ${st(1.8)}/><path d="M0 22v6" ${st(1.2)}/>`;
const SMILE = `<path d="M0 17v2.500M-8 20q4 5 8 0 4 5 8 0" fill="none" ${st(2)}/>`;
const LAUGH = `<path d="M-9 18q9 5 18 0-1 10-9 10t-9-10Z" fill="#8E2F36" ${st(1.8)}/><path d="M-4 25q4-3 8 0-1 3-4 3t-4-3Z" fill="#F28B82"/>`;
const CHEEKS = `<ellipse cx="-31" cy="14" rx="6" ry="4" fill="#F28B82" opacity=".55"/><ellipse cx="31" cy="14" rx="6" ry="4" fill="#F28B82" opacity=".55"/>`;
const onHead = (inner) => `<g transform="translate(0 -78)">${inner}</g>`;
const head = (eyes) =>
  onHead(`${ear(-1)}${ear(1)}
<path d="M0-35C27-35 45-19 45 3 45 23 27 34 0 34S-45 23-45 3C-45-19-27-35 0-35Z" fill="${FUR}" ${st()}/>
<path d="M0-33v11M-10-31l2 9M10-31l-2 9M-43 4l9 1M-41 12l8-1M43 4l-9 1M41 12l-8-1" stroke="${DARK}" stroke-width="4" stroke-linecap="round" fill="none"/>
<ellipse cx="0" cy="18" rx="17" ry="12" fill="${BELLY}"/>${eyes === "happy" ? CHEEKS : ""}${EYES[eyes]}
<path d="M-4.5 11h9q-1 5-4.5 6-3.500-1-4.500-6Z" fill="${NOSE}"/>${eyes === "happy" ? LAUGH : eyes === "lick" ? TONGUE : SMILE}
<path d="M-27 16l-23-3M-27 21l-21 5M27 16l23-3M27 21l21 5" stroke="${LINE}" stroke-width="1.3" opacity=".6" stroke-linecap="round"/>`);

function hat(t) {
  if (t === "winter")
    return `<path d="M-31-22C-30-54 30-54 31-22Z" fill="#4C8FD6" stroke="#28578A" stroke-width="2.2"/><path d="M-15-43v20M0-46v22M15-43v20" stroke="#3576BB" stroke-width="2.4"/><rect x="-35" y="-29" width="70" height="12" rx="6" fill="#EAF3FC" stroke="#28578A" stroke-width="2.2"/><circle cx="0" cy="-49" r="8" fill="#EAF3FC" stroke="#28578A" stroke-width="2.2"/>`;
  if (t === "spring") {
    const f = (x, y, s, k) =>
      `<g transform="translate(${x} ${y}) scale(${s})">${[0, 72, 144, 216, 288].map((a) => `<circle cx="0" cy="-6" r="5.2" fill="${k}" stroke="#A33A6C" stroke-width="1.2" transform="rotate(${a})"/>`).join("")}<circle r="3.8" fill="#FFD34D"/></g>`;
    return (
      `<path d="M-32-22Q0-42 32-22" fill="none" stroke="#4C9A57" stroke-width="4" stroke-linecap="round"/>` +
      f(-24, -28, 1, "#F9A8CF") +
      f(0, -34, 1.25, "#FFC9E1") +
      f(24, -28, 1, "#F9A8CF")
    );
  }
  if (t === "summer")
    return `<g transform="translate(0 1)"><rect x="-30" y="-9" width="26" height="19" rx="8" fill="#16202E"/><rect x="4" y="-9" width="26" height="19" rx="8" fill="#16202E"/><path d="M-5-3h10M-30-3l-9-3M30-3l9-3" stroke="#16202E" stroke-width="3.4" stroke-linecap="round"/><path d="M-24-4l7 0M10-4l7 0" stroke="#7FD0F2" stroke-width="3" stroke-linecap="round"/></g>`;
  if (t === "autumn")
    return `<g transform="translate(2 -34) rotate(-12)"><path d="M0 8C-20 2-18-16 0-24 18-16 20 2 0 8Z" fill="#E2662A" stroke="#8C3510" stroke-width="2.2"/><path d="M0 12V-16M0-2l-8-7M0-2l8-7" stroke="#8C3510" stroke-width="2" fill="none" stroke-linecap="round"/></g>`;
  if (t === "newyear")
    return `<path d="M-30-24C-22-54 4-66 34-54 22-50 24-38 29-24Z" fill="#D93A3F" stroke="#8E1B22" stroke-width="2.2" stroke-linejoin="round"/><rect x="-35" y="-30" width="69" height="12" rx="6" fill="#fff" stroke="#C9B9B0" stroke-width="2"/><circle cx="35" cy="-52" r="7.5" fill="#fff" stroke="#C9B9B0" stroke-width="2"/>`;
  return "";
}

const layers = {
  tail,
  body,
  "head-open": head("open"),
  "head-closed": head("closed"),
  "head-happy": head("happy"),
  "head-lick": head("lick"),
  paw,
  marks,
  popcorn,
  ...Object.fromEntries(["winter", "spring", "summer", "autumn", "newyear"].map((s) => [`hat-${s}`, onHead(hat(s))])),
};
const browser = await chromium.launch(
  process.env.E2E_CHROME ? { executablePath: process.env.E2E_CHROME } : { channel: "chrome" },
);
const page = await browser.newPage({ viewport: { width: PX, height: PX } });
for (const [name, svg] of Object.entries(layers)) {
  await page.setContent(
    `<style>body{margin:0}svg{display:block}</style><svg xmlns="http://www.w3.org/2000/svg" width="${PX}" height="${PX}" viewBox="${VIEW.join(" ")}">${svg}</svg>`,
  );
  await page.screenshot({ path: `${OUT}/${name}.png`, omitBackground: true });
}
await browser.close();
