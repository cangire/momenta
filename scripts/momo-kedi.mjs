// Asistan kedisi Momo'nun görselleri. Çizim burada; değişince: node scripts/momo-kedi.mjs
// Katmanlar aynı tuvalde üst üste gelir (components/momo-cat.tsx): gövde, kulaklar, baş (açık / kapalı / sevinçli), şapka;
// jestlerde mısır kutusu, esneyen ağız, dil ve kelebek; bitirince gözlük ya da kulaklık. Kuyruk ve ön bacaklar resim değil: components/momo-tail.tsx, momo-arm.tsx.
// Kullanılan tarayıcı: kurulu Chrome ya da E2E_CHROME.
import { chromium } from "playwright-core";

const OUT = "apps/mobile/assets/images/momo";
/** Tuval: zemin çizgisi y=0; boyun (0,-46) ve kulak dipleri (±27,-97) bileşenlerdeki *ORIGIN ile aynı. */
const VIEW = [-73, -142, 146, 146];
const PX = 384;
const FUR = "#F2A33A",
  DARK = "#C9741A",
  BELLY = "#FFE9C7",
  EAR = "#F7B9A5",
  NOSE = "#D9685E",
  LINE = "#4A2A0C",
  EYE = "#2B1A0B";
const st = (w = 2.4) => `stroke="${LINE}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"`;

const body = `<path d="M-32 0C-40-30-26-66 0-66S40-30 32 0Z" fill="${FUR}" ${st()}/><path d="M-15 0C-20-24-12-46 0-46S20-24 15 0Z" fill="${BELLY}"/>
<path d="M-36-22l10 1M-37-13l10 0M36-22l-10 1M37-13l-10 0" stroke="${DARK}" stroke-width="4" stroke-linecap="round"/>`;

/** Boş kutu: içindeki taneleri uygulama çizer (momo-popcorn.tsx), döküldükçe eksilsinler. */
const popcorn = `<path d="M-70-20h20l-3 20h-14Z" fill="#fff" stroke="#8E1B22" stroke-width="2" stroke-linejoin="round"/><path d="M-66.500-19h4l.8 18h-3Z M-57.500-19h4l-1.800 18h-3Z" fill="#D93A3F"/><ellipse cx="-60" cy="-20" rx="10" ry="3.200" fill="#5A1519" stroke="#8E1B22" stroke-width="2"/>`;

/** Yatarken ve sıçrarken gövdesi (başı ayrı katman, momo-cat.tsx yerine taşır). Hepsi momo-nap.tsx'te. */
const limb = (d) =>
  `<path d="${d}" ${st(16.4)} fill="none"/><path d="${d}" stroke="${FUR}" stroke-width="11.600" stroke-linecap="round" fill="none"/>`;
const leap = `${limb("M52-74C66-78 70-90 63-100")}<path d="M65-95L63-100" stroke="${DARK}" stroke-width="11.600" stroke-linecap="round"/>${limb("M44-58L62-40")}${limb("M-8-56L-34-42")}<path d="M-34-84C-14-94 34-90 50-76 62-64 56-48 42-46 20-42-16-44-34-56Z" fill="${FUR}" ${st(2.4)}/><path d="M-30-56C-10-46 16-45 36-47 20-56-10-58-30-60Z" fill="${BELLY}"/><path d="M14-86q4 7 2 14M29-83q4 7 1 14M43-77q3 6-1 12" stroke="${DARK}" stroke-width="4.500" stroke-linecap="round" fill="none"/>${limb("M36-54L50-34")}${limb("M-16-54L-44-48")}`;
/** Arka ayaklarının üstünde: altı yuvarlak gövde ve yerde kalan iki bacak (momo-stand.tsx). */
const upright = `<path d="M-31-14C-39-36-26-66 0-66S39-36 31-14C27 3-27 3-31-14Z" fill="${FUR}" ${st()}/><path d="M-16-12C-20-28-12-46 0-46S20-28 16-12C12-1-12-1-16-12Z" fill="${BELLY}"/><path d="M-36-24l10 1M-36-15l10-1M36-24l-10 1M36-15l-10-1" stroke="${DARK}" stroke-width="4" stroke-linecap="round"/>`;
const hind = [-1, 1]
  .map(
    (s) =>
      `<path d="M${s * 16}-36V-9" ${st(21)} fill="none"/><path d="M${s * 8}0C${s * 4}-11 ${s * 28}-12 ${s * 29}-4 ${s * 29} 0 ${s * 27} 0 ${s * 25} 0Z" fill="${FUR}" ${st()}/><path d="M${s * 16}-36V-8" stroke="${FUR}" stroke-width="16.200" stroke-linecap="round" fill="none"/><path d="M${s * 16}-1.500v-3.500M${s * 21.5}-1.500v-3.500" ${st(1.6)}/>`,
  )
  .join("");
/** Karnını yalarken havaya kaldırdığı arka bacak: kalçadan (-20,-9) yana uzanır, tabanı bize bakar (momo-stand.tsx). */
const legUp = `<path d="M-18-11C-34-9-45-20-52-38" ${st(21)} fill="none"/><path d="M-18-11C-34-9-45-20-52-38" stroke="${FUR}" stroke-width="16.200" stroke-linecap="round" fill="none"/><g transform="translate(-53.500 -42) rotate(-20)"><ellipse rx="10.500" ry="11.500" fill="${FUR}" ${st()}/><ellipse cy="3" rx="4.600" ry="3.900" fill="${EAR}"/><circle cx="-5" cy="-3" r="2" fill="${EAR}"/><circle cy="-5.500" r="2.100" fill="${EAR}"/><circle cx="5" cy="-3" r="2" fill="${EAR}"/></g>`;
/** Üstünde hamur yoğurduğu minder (momo-cushion.tsx). */
const cushion = `<path d="M-40-26C-20-31 20-31 40-26 48-24 45-19 43-13 45-6 48-1 40 0 20 3-20 3-40 0-48-1-45-6-43-13-45-19-48-24-40-26Z" fill="#8F7BFF" stroke="#4A3BA8" stroke-width="2.400" stroke-linejoin="round"/><path d="M-36-21C-18-25 18-25 36-21" fill="none" stroke="#B9ACFF" stroke-width="3" stroke-linecap="round"/><path d="M-30-3C-14-1 14-1 30-3" fill="none" stroke="#6F5BE0" stroke-width="2.600" stroke-linecap="round"/><circle cx="-42" cy="-24" r="3" fill="#FFD34D" stroke="#4A3BA8" stroke-width="1.600"/><circle cx="42" cy="-24" r="3" fill="#FFD34D" stroke="#4A3BA8" stroke-width="1.600"/>`;
/** Yandan yürüyüş: iki adım resmi sırayla görünür. Bacaklar [omuzdan, yere]; ilk ikisi arkada kalan bacaklar. */
const walk = ([farFront, farHind, front, hind]) => {
  const leg = (x, to) => limb(`M${x}-25L${to}-8.500`);
  return `${limb("M50-46C62-50 68-60 63-72")}<path d="M64.500-67L63-72" stroke="${DARK}" stroke-width="11.600" stroke-linecap="round"/>${leg(-8, farFront)}${leg(34, farHind)}<path d="M-34-56C-14-66 32-64 48-50 60-38 54-20 40-18 18-14-14-16-32-28Z" fill="${FUR}" ${st()}/><path d="M12-59q4 7 2 14M26-57q4 7 1 14M40-51q3 6-1 12" stroke="${DARK}" stroke-width="4.500" stroke-linecap="round" fill="none"/>${leg(-14, front)}${leg(42, hind)}`;
};
/** Kutunun içinde kıvrılmış sırtı; önden sarkan patisi ve kuyruğu ayrı. */
const curl = `<path d="M-36-4C-40-34-20-53 8-53 32-53 43-36 41-4Z" fill="${FUR}" ${st(2.4)}/><path d="M12-52q5 7 3 14M26-47q4 6 1 13M36-38q3 5-1 11" stroke="${DARK}" stroke-width="4.500" stroke-linecap="round" fill="none"/>`;
const drape = `<path d="M-36-27C-36-33-24-33-24-27V-18C-24-12-36-12-36-18Z" fill="${FUR}" ${st(2.2)}/><path d="M-32-15.500v-3M-28-15.500v-3" ${st(1.6)}/><path d="M22-28C33-29 35-22 34-12" ${st(15)} fill="none"/><path d="M22-28C33-29 35-22 34-12" stroke="${FUR}" stroke-width="10.500" stroke-linecap="round" fill="none"/><path d="M34.300-15L34-12" stroke="${DARK}" stroke-width="10.500" stroke-linecap="round"/>`;
/** Gece kıvrılıp yattığı hâli. */
const lying = `<path d="M-44 0C-54-26-30-50 8-52 46-53 66-32 63-12 62-4 58 0 52 0Z" fill="${FUR}" ${st(2.4)}/><path d="M22-50q4 8 2 15M37-46q3 7 0 14M50-37q1 6-3 11" stroke="${DARK}" stroke-width="4.500" stroke-linecap="round" fill="none"/><path d="M30-3C24-22 44-30 55-18" fill="none" ${st(2.2)}/>${[`${LINE} 16.5`, `${FUR} 12`].map((x) => `<path d="M55-9C46-7 24-8 6-8" stroke="${x.split(" ")[0]}" stroke-width="${x.split(" ")[1]}" stroke-linecap="round" fill="none"/>`).join("")}<path d="M14-8H6" stroke="${DARK}" stroke-width="12" stroke-linecap="round"/><path d="M-52-1C-59-1-59-12-50-12H-30V-1Z" fill="${FUR}" ${st(2.2)}/><path d="M-53.500-4.500v-3M-49.500-4v-3" ${st(1.6)}/>`;
/** Yanına gelen karton kutu: arkası Momo'nun ardında, önü önünde. */
const boxBack = `<path d="M-49-33L-42-43H42L49-33Z" fill="#8A6237" stroke="#6B4520" stroke-width="2.3" stroke-linejoin="round"/>`;
const boxFront = `<path d="M-49-33H49L46 0H-46Z" fill="#CB9A60" stroke="#6B4520" stroke-width="2.3" stroke-linejoin="round"/><path d="M-49-33H49L52-23H-52Z" fill="#DDB07A" stroke="#6B4520" stroke-width="2.3" stroke-linejoin="round"/><g fill="#8A6237" transform="translate(0 1) scale(1.25)"><ellipse cx="0" cy="-7.500" rx="4" ry="3.200"/><circle cx="-5" cy="-11.500" r="1.600"/><circle cx="-1.800" cy="-13.300" r="1.600"/><circle cx="1.800" cy="-13.300" r="1.600"/><circle cx="5" cy="-11.500" r="1.600"/></g>`;

/** Kulaklar ayrı katman: baştan önce çizilir, dipleri yüzün altında kalır, uygulama dibinden oynatır. */
const ear = (s) =>
  onHead(`<path d="M${s * 38}-12C${s * 42}-32 ${s * 41}-46 ${s * 37}-50 ${s * 28}-49 ${s * 16}-40 ${s * 10}-32L${s * 20}-4Z" fill="${FUR}" ${st()}/>
<path d="M${s * 33}-24C${s * 35}-35 ${s * 35}-40 ${s * 33}-42 ${s * 27}-40 ${s * 21}-35 ${s * 18}-31Z" fill="${EAR}"/>`);
const EYES = {
  closed: `<path d="M-23 3q7 6 14 0M9 3q7 6 14 0" fill="none" ${st(3)}/>`,
  happy: `<path d="M-24 5q8-10 15 0M9 5q8-10 15 0" fill="none" ${st(3.2)}/>`,
};
/** Esnerken gözler sıkılır. */
EYES.yawn = `<path d="M-25-1q8 9 16 1M9 0q8 8 16-1" fill="none" ${st(3)}/>`;
/** Açık gözler başın üstünde ayrı: göz akı ve göz bebeği. Göz bebeği (sol gözde çizili) uygulamada her gözde ayrı kayar (momo-eyes.tsx). */
const whites = [-17, 17].map((x) => `<ellipse cx="${x}" cy="1" rx="9" ry="10" fill="#FFFDF7" ${st(2.2)}/>`).join("");
const pupil = `<ellipse cx="-17" cy="1" rx="6" ry="7.300" fill="${EYE}"/><circle cx="-15" cy="-2" r="2.300" fill="#fff"/>`;
EYES.none = "";
/** Esneyen ağız ayrı katman; uygulama üst kenarından aşağı açar. */
const yawn = `<path d="M-11 19C-11 15 11 15 11 19 13 32 8 38 0 38S-13 32-11 19Z" fill="#8E2F36" ${st(2)}/><path d="M-7.500 32q7.500-7 15 0-2 5-7.500 5t-7.500-5Z" fill="#F28B82"/><path d="M-8 17.500l1.800 4.500 1.800-5M8 17.500l-1.800 4.500-1.800-5" fill="#fff"/>`;
/** Yalarken ağızdan uzayan dil; kökü gülüşün altında kalsın diye üstüne ağız çizgisi yeniden konur. */
const TONGUE = `<path d="M-5 20.500v9a5 5 0 0 0 10 0v-9" fill="#F28B82" ${st(1.8)}/><path d="M0 23v6" ${st(1.2)}/>`;
const SMILE = `<path d="M0 17v2.500M-8 20q4 5 8 0 4 5 8 0" fill="none" ${st(2)}/>`;
const LAUGH = `<path d="M-9 18q9 5 18 0-1 10-9 10t-9-10Z" fill="#8E2F36" ${st(1.8)}/><path d="M-4 25q4-3 8 0-1 3-4 3t-4-3Z" fill="#F28B82"/>`;
/** Burun ayrı katman: koklarken ve hapşırırken oynar (momo-nose.tsx). */
const NOSE_SHAPE = `<path d="M-6.800 11.500C-6.800 8.500-3 8.300 0 8.300S6.800 8.500 6.800 11.500 2.500 17.300 0 17.300-6.800 14.500-6.800 11.500Z" fill="${NOSE}" ${st(1.7)}/><ellipse cx="-2.200" cy="10.700" rx="2.300" ry="1.100" fill="#fff" opacity=".55"/><path d="M-3.600 14l1.200.8M3.600 14l-1.200.8" ${st(1.3)}/>`;
/** Kızınca: aynı gözlerin üstüne inen çatık göz kapakları ve gülüşün yerine asık ağız. */
const CROSS = `${[-1, 1].map((s) => `<path d="M${s * 28.5}-7L${s * 28}-13H${s * 6}L${s * 5.5}-.5Z" fill="${FUR}"/><path d="M${s * 28}-7.500L${s * 6}-.5" ${st(3.2)}/>`).join("")}<ellipse cx="0" cy="21.500" rx="12" ry="6.500" fill="${BELLY}"/><path d="M0 17v2.500M-8 24q3-4.500 8-4.500T8 24" fill="none" ${st(2)}/>`;
const CHEEKS = `<ellipse cx="-31" cy="14" rx="6" ry="4" fill="#F28B82" opacity=".55"/><ellipse cx="31" cy="14" rx="6" ry="4" fill="#F28B82" opacity=".55"/>`;
const onHead = (inner) => `<g transform="translate(0 -78)">${inner}</g>`;
const head = (eyes) =>
  onHead(`<path d="M0-35C27-35 45-19 45 3 45 23 27 34 0 34S-45 23-45 3C-45-19-27-35 0-35Z" fill="${FUR}" ${st()}/>
<path d="M0-33v11M-10-31l2 9M10-31l-2 9M-43 4l9 1M-41 12l8-1M43 4l-9 1M41 12l-8-1" stroke="${DARK}" stroke-width="4" stroke-linecap="round" fill="none"/>
<ellipse cx="0" cy="18" rx="17" ry="12" fill="${BELLY}"/>${eyes === "happy" ? CHEEKS : ""}${EYES[eyes]}
${{ happy: LAUGH, yawn: "" }[eyes] ?? SMILE}`);
/** Bıyıklar ayrı katman: uygulama yanaktaki dibinden (±27,18.5) oynatır (momo-whiskers.tsx). */
const whiskers = (s) =>
  onHead(
    `<path d="M${s * 27} 16l${s * 23}-3M${s * 27} 21l${s * 21} 5" stroke="${LINE}" stroke-width="1.3" opacity=".6" stroke-linecap="round"/>`,
  );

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
    return `<g transform="translate(0 1)"><rect x="-31" y="-12" width="28" height="24" rx="10" fill="#16202E"/><rect x="3" y="-12" width="28" height="24" rx="10" fill="#16202E"/><path d="M-5-3h10M-30-3l-9-3M30-3l9-3" stroke="#16202E" stroke-width="3.4" stroke-linecap="round"/><path d="M-24-4l7 0M10-4l7 0" stroke="#7FD0F2" stroke-width="3" stroke-linecap="round"/></g>`;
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

/** Yandan baş (momo-side.tsx): yürürken ve kutu taşırken. Burnu gittiği yana (tuvalde sola) uzanır, tek gözü görünür. */
const sideNose = `<path d="M-47.5 12.5C-50 9.5 -48.5 5.5 -44.5 5 -40.5 4.8 -39 6.5 -40 9 -41 11.5 -44 14 -47.5 12.5Z" fill="${NOSE}" ${st(1.7)}/><ellipse cx="-44.8" cy="7.300" rx="1.900" ry="1" fill="#fff" opacity=".55"/>`;
const side = `<path d="M-24 -20C-30 -34 -31 -45 -28 -50 -20 -50 -8 -42 -2 -32Z" fill="${FUR}" ${st()}/><path d="M-20 -29C-24 -36 -25 -41 -24 -44 -19 -43 -12 -37 -8 -32Z" fill="${EAR}"/>
<path d="M4 -35C30 -35 46 -18 46 3 46 23 28 34 4 34 -12 34 -24 33 -33 29.5 -41.5 31 -45 27.5 -44.8 21.5 -46.5 20 -47.2 16 -46.8 12.5 -46.5 7 -44 4.5 -41 3.5 -41 -19 -22 -35 4 -35Z" fill="${FUR}" ${st()}/>
<path d="M-41 4.7C-44 5.5 -46.1 8.5 -46.1 13 -46 17 -45.5 19.5 -44.1 21 -44.2 27 -41 29.5 -33 28.2 -24 26.5 -20.5 20.5 -23 14 -26 7.5 -33 4 -41 4.7Z" fill="${BELLY}"/>
<path d="M-45 17.5C-43.5 21.5 -39 22 -33 18" fill="none" ${st(2)}/>${sideNose}
<path d="M-14 -32l1 9M-2 -34.5v11M10 -34.5l-1 10M45 4l-9 1M43.5 12l-8 -1" stroke="${DARK}" stroke-width="4" stroke-linecap="round" fill="none"/>
<ellipse cx="-23" cy="-2" rx="8" ry="10" fill="#FFFDF7" ${st(2.2)}/><ellipse cx="-25" cy="-1.500" rx="5" ry="7.300" fill="${EYE}"/><circle cx="-24" cy="-4.500" r="2.200" fill="#fff"/>
<path d="M-27 15l22 -4M-27 20l21 4" stroke="${LINE}" stroke-width="1.3" opacity=".6" stroke-linecap="round"/>
<path d="M6 -22C7 -40 13 -51 19 -54 27 -49 33 -36 33 -19" fill="${FUR}" ${st()}/><path d="M12 -28C13 -38 16 -44 19.5 -46.5 24 -43 27.5 -36 28 -27Z" fill="${EAR}"/>`;
/** Kutunun kenarını dişlerken onun önüne gelen üst çenesi. */
const sideBite = `<path d="M-43.8 18l1.7 6 2.8 -5.5M-39 19l1.5 5 2.5 -5.5" fill="#fff" ${st(1.2)}/><path d="M-40 4.7C-44 5.5 -46.5 9 -46.4 14 -46.2 18 -44 20 -41.5 20.3 -36 20.5 -31 19 -28 15L-29 8Z" fill="${BELLY}"/><path d="M-41 3.7C-44 4.5 -47 8 -46.8 14 -46.5 19 -43.5 21 -41 21 -36 21 -31 19.5 -28.5 16" fill="none" ${st(2)}/>${sideNose}`;
/** Gözlük ve kulaklığın yandan hâli; şapkalar iki yönde de aynı. */
const SIDE_GEAR = {
  summer: `<path d="M-14-4L24-8" stroke="#16202E" stroke-width="3.4" stroke-linecap="round"/><rect x="-36" y="-12" width="24" height="23" rx="9" fill="#16202E"/><path d="M-30-5l6 0" stroke="#7FD0F2" stroke-width="3" stroke-linecap="round"/>`,
  cinema: `<path d="M-14-6L24-9" ${st(3.4)}/><path d="M-37-11H-12L-14 12H-33Z" fill="#fff" stroke="#8B93A3" stroke-width="2" stroke-linejoin="round"/><path d="M-33-7H-16L-17.500 8H-30.500Z" fill="#E5383B"/>`,
  reading: `<path d="M-11-2L24-7" fill="none" ${st(2.6)}/><ellipse cx="-24" cy="-1" rx="12" ry="13.500" fill="#DDEFFF" fill-opacity=".1" stroke="#7A2E3A" stroke-width="3"/>`,
  headphones: `<path d="M20 0C20-18 14-32 4-38" fill="none" stroke="#2B3550" stroke-width="7" stroke-linecap="round"/><ellipse cx="20" cy="3" rx="11" ry="15" fill="#5B6CF0" stroke="#2B3550" stroke-width="2.400"/>`,
};
const layers = {
  body,
  "ear-left": ear(-1),
  "ear-right": ear(1),
  "whiskers-left": whiskers(-1),
  "whiskers-right": whiskers(1),
  "head-closed": head("closed"),
  "head-happy": head("happy"),
  tongue: onHead(TONGUE),
  smile: onHead(SMILE),
  side: onHead(side),
  "side-bite": onHead(sideBite),
  ...Object.fromEntries(Object.entries(SIDE_GEAR).map(([name, svg]) => [`side-${name}`, onHead(svg)])),
  nose: onHead(NOSE_SHAPE),
  cross: onHead(CROSS),
  "head-yawn": head("yawn"),
  "head-blank": head("none"),
  eyes: onHead(whites),
  pupil: onHead(pupil),
  yawn: onHead(yawn),
  butterfly,
  ...Object.fromEntries(Object.entries(GEAR).map(([name, svg]) => [`gear-${name}`, onHead(svg)])),
  popcorn,
  upright,
  hind,
  "leg-up": legUp,
  cushion,
  leap,
  "walk-1": walk([-2, 27, -24, 48]),
  "walk-2": walk([-20, 42, -9, 34]),
  curl,
  drape,
  lying,
  "box-back": boxBack,
  "box-front": boxFront,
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
