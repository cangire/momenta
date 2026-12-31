// Asistan kedisi Momo'nun görselleri. Çizim burada; değişince: node scripts/momo-kedi.mjs
// Katmanlar aynı tuvalde üst üste gelir (components/momo-cat.tsx): gövde, kulaklar, baş (açık / kapalı / sevinçli / yalayan), şapka;
// jestlerde pati, tırmık izi, mısır kutusu, esneyen ağız ve kelebek; bitirince gözlük ya da kulaklık. Kuyruk resim değil: components/momo-tail.tsx.
// Kullanılan tarayıcı: kurulu Chrome ya da E2E_CHROME.
import { chromium } from "playwright-core";

const OUT = "apps/mobile/assets/images/momo";
/** Tuval: zemin çizgisi y=0; omuz (-25,-32), boyun (0,-46) ve kulak dipleri (±27,-97) bileşenlerdeki *ORIGIN ile aynı. */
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

const body = `<path d="M-32 0C-40-30-26-66 0-66S40-30 32 0Z" fill="${FUR}" ${st()}/><path d="M-15 0C-20-24-12-46 0-46S20-24 15 0Z" fill="${BELLY}"/>
<path d="M-36-22l10 1M-37-13l10 0M36-22l-10 1M37-13l-10 0" stroke="${DARK}" stroke-width="4" stroke-linecap="round"/>
<path d="M-22 0c-2-12 18-12 18 0ZM4 0c0-12 20-12 18 0Z" fill="${BELLY}" ${st()}/>`;

/** Omuzdan sola uzanan pati; uygulama omuzdan döndürür. Omuz ucu çizgisiz: gövdeden çıkıyor gibi durur. */
const paw = `<path d="M-25-41.500C-32-42.500-40-42-47-41.500A9.500 9.500 0 0 0-47-22.500C-40-22-32-22-25-23C-18-25-17-38-25-41.500Z" fill="${FUR}"/>
<path d="M-46.500-41.600C-41-37-41-27-46.500-22.500A9.500 9.500 0 0 1-46.500-41.600Z" fill="${BELLY}"/>
<path d="M-31-42.500C-36-42.400-42-42-47-41.500A9.500 9.500 0 0 0-47-22.500C-43-22.200-39-22-35-22" fill="none" ${st()}/>
<path d="M-56-35l4.500.8M-56-29.200l4.500-.6" fill="none" ${st(1.7)}/>`;
/** Uzanan ince kol: gövdenin arkasından çıkar, kökü gövdenin altında kalır. El ayrı katman: bilekten (-41,-27) kıvrılır. */
const arm = `<path d="M-2-33.500C-16-34-30-33.500-41-33.500A6.500 6.500 0 0 0-41-20.500C-30-20.500-16-20-2-20.500Z" fill="${FUR}"/>
<path d="M-2-33.500C-16-34-30-33.500-41-33.500M-2-20.500C-16-20-30-20.500-41-20.500" fill="none" ${st()}/>`;
const hand = `<path d="M-41-33.500C-44-33.500-46-34.300-48.500-34.300A7.300 7.300 0 0 0-48.500-19.700C-46-19.700-44-20.500-41-20.500A6.500 6.500 0 0 0-41-33.500Z" fill="${FUR}"/>
<path d="M-48-34.300C-44.500-31-44.500-23-48-19.700A7.300 7.300 0 0 1-48-34.300Z" fill="${BELLY}"/>
<path d="M-41-33.500C-44-33.500-46-34.300-48.500-34.300A7.300 7.300 0 0 0-48.500-19.700C-46-19.700-44-20.500-41-20.500" fill="none" ${st()}/>
<path d="M-55.500-29l3.800.6M-55.500-25l3.800-.5" fill="none" ${st(1.5)}/>`;
const marks = `<path d="M-64-52q-6 16-1 32M-55-54q-6 17-1 35M-46-52q-6 16-1 32" fill="none" stroke="${DARK}" stroke-width="3" stroke-linecap="round"/>`;
/** Boş kutu: içindeki taneleri uygulama çizer (momo-popcorn.tsx), döküldükçe eksilsinler. */
const popcorn = `<path d="M-70-20h20l-3 20h-14Z" fill="#fff" stroke="#8E1B22" stroke-width="2" stroke-linejoin="round"/><path d="M-66.500-19h4l.8 18h-3Z M-57.500-19h4l-1.800 18h-3Z" fill="#D93A3F"/><ellipse cx="-60" cy="-20" rx="10" ry="3.200" fill="#5A1519" stroke="#8E1B22" stroke-width="2"/>`;

/** Kulaklar ayrı katman: baştan önce çizilir, dipleri yüzün altında kalır, uygulama dibinden oynatır. */
const ear = (s) =>
  onHead(`<path d="M${s * 38}-12C${s * 42}-32 ${s * 41}-46 ${s * 37}-50 ${s * 28}-49 ${s * 16}-40 ${s * 10}-32L${s * 20}-4Z" fill="${FUR}" ${st()}/>
<path d="M${s * 33}-24C${s * 35}-35 ${s * 35}-40 ${s * 33}-42 ${s * 27}-40 ${s * 21}-35 ${s * 18}-31Z" fill="${EAR}"/>`);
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
/** Esnerken gözler sıkılır. */
EYES.yawn = `<path d="M-25-1q8 9 16 1M9 0q8 8 16-1" fill="none" ${st(3)}/>`;
/** Bakışı uygulama kaydırır: gözler ayrı katman. */
EYES.none = "";
/** Esneyen ağız ayrı katman; uygulama üst kenarından aşağı açar. */
const yawn = `<path d="M-11 19C-11 15 11 15 11 19 13 32 8 38 0 38S-13 32-11 19Z" fill="#8E2F36" ${st(2)}/><path d="M-7.500 32q7.500-7 15 0-2 5-7.500 5t-7.500-5Z" fill="#F28B82"/><path d="M-8 17.500l1.800 4.500 1.800-5M8 17.500l-1.800 4.500-1.800-5" fill="#fff"/>`;
const TONGUE = `<path d="M-8 19q8 5 16 0" fill="none" ${st(2)}/><path d="M-5 20.500q5 2 10 0v7a5 5 0 0 1-10 0Z" fill="#F28B82" ${st(1.8)}/><path d="M0 22v6" ${st(1.2)}/>`;
const SMILE = `<path d="M0 17v2.500M-8 20q4 5 8 0 4 5 8 0" fill="none" ${st(2)}/>`;
const LAUGH = `<path d="M-9 18q9 5 18 0-1 10-9 10t-9-10Z" fill="#8E2F36" ${st(1.8)}/><path d="M-4 25q4-3 8 0-1 3-4 3t-4-3Z" fill="#F28B82"/>`;
const CHEEKS = `<ellipse cx="-31" cy="14" rx="6" ry="4" fill="#F28B82" opacity=".55"/><ellipse cx="31" cy="14" rx="6" ry="4" fill="#F28B82" opacity=".55"/>`;
const onHead = (inner) => `<g transform="translate(0 -78)">${inner}</g>`;
const head = (eyes) =>
  onHead(`<path d="M0-35C27-35 45-19 45 3 45 23 27 34 0 34S-45 23-45 3C-45-19-27-35 0-35Z" fill="${FUR}" ${st()}/>
<path d="M0-33v11M-10-31l2 9M10-31l-2 9M-43 4l9 1M-41 12l8-1M43 4l-9 1M41 12l-8-1" stroke="${DARK}" stroke-width="4" stroke-linecap="round" fill="none"/>
<ellipse cx="0" cy="18" rx="17" ry="12" fill="${BELLY}"/>${eyes === "happy" ? CHEEKS : ""}${EYES[eyes]}
<path d="M-4.5 11h9q-1 5-4.5 6-3.500-1-4.500-6Z" fill="${NOSE}"/>${{ happy: LAUGH, lick: TONGUE, yawn: "" }[eyes] ?? SMILE}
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

/** İzlediğine göre taktıkları: filmde 3B gözlük, kitapta okuma gözlüğü, müzikte ve oyunda kulaklık. */
const GEAR = {
  cinema: `<path d="M-33-6l-11-3M33-6l11-3" ${st(3.4)}/><path d="M-33-11H33Q36-11 35.500-7L33 9Q32.500 12 29 12H9Q6 12 4.500 9L2.500 5Q0 2-2.500 5L-4.500 9Q-6 12-9 12H-29Q-32.500 12-33 9L-35.500-7Q-36-11-33-11Z" fill="#fff" stroke="#8B93A3" stroke-width="2" fill-rule="evenodd"/><path d="M-30-6.500H-5L-8.500 7.500H-28Z" fill="#E5383B"/><path d="M30-6.500H5L8.500 7.500H28Z" fill="#1F9BD7"/><path d="M-27-4l5 0M9-4l5 0" stroke="#fff" stroke-width="2.4" stroke-linecap="round" opacity=".7"/>`,
  reading: `<path d="M-31-1l-13-4M31-1l13-4" fill="none" ${st(2.6)}/><path d="M-4-1q4-4 8 0" fill="none" ${st(2.8)}/>${[-17, 17].map((x) => `<circle cx="${x}" cy="1" r="13.500" fill="#DDEFFF" fill-opacity=".1" stroke="#7A2E3A" stroke-width="3"/>`).join("")}`,
  headphones: `<path d="M-45 0C-47-52 47-52 45 0" fill="none" stroke="#2B3550" stroke-width="7" stroke-linecap="round"/><path d="M-41-20C-32-43 32-43 41-20" fill="none" stroke="#7C8BB8" stroke-width="2" stroke-linecap="round"/>${[-1, 1].map((s) => `<rect x="${s * 46 - 8}" y="-13" width="16" height="30" rx="7.500" fill="#5B6CF0" stroke="#2B3550" stroke-width="2.400"/>`).join("")}`,
};
/** Kelebek tuvalin tam ortasında: uygulama oradan uçurur, kanatlarını çırpar. */
const butterfly = `<g transform="translate(0 -69)">${[-1, 1].map((s) => `<path d="M0-1C${s * 3}-12 ${s * 15}-14 ${s * 14}-6 ${s * 13.5}-1 ${s * 6} 1 0 1Z" fill="#8F7BFF" stroke="#4A3BA8" stroke-width="1.600" stroke-linejoin="round"/><path d="M0 1C${s * 5} 0 ${s * 12} 2 ${s * 10} 8 ${s * 7} 12 ${s * 2} 9 0 3Z" fill="#F59AD0" stroke="#4A3BA8" stroke-width="1.600" stroke-linejoin="round"/><circle cx="${s * 9.5}" cy="-7" r="2" fill="#fff" opacity=".85"/><path d="M0-6q${s * 1.5}-5 ${s * 4}-6" fill="none" stroke="${LINE}" stroke-width="1.200" stroke-linecap="round"/>`).join("")}<path d="M0-6V8" stroke="${LINE}" stroke-width="3" stroke-linecap="round"/></g>`;

const layers = {
  body,
  "ear-left": ear(-1),
  "ear-right": ear(1),
  "head-open": head("open"),
  "head-closed": head("closed"),
  "head-happy": head("happy"),
  "head-lick": head("lick"),
  "head-yawn": head("yawn"),
  "head-blank": head("none"),
  eyes: onHead(EYES.open),
  yawn: onHead(yawn),
  butterfly,
  ...Object.fromEntries(Object.entries(GEAR).map(([name, svg]) => [`gear-${name}`, onHead(svg)])),
  paw,
  arm,
  hand,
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
