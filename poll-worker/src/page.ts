import { type Mode, MODES, type Palette } from "./options.ts";

const vars = (o: Palette) =>
  `--bg:${o.bg};--su:${o.surface};--bo:${o.border};--tx:${o.text};--mu:${o.muted};--ac:${o.accent};--fi:${o.fill};--ft:${o.fillText}`;

/** Ana sayfanın küçük taslağı; kapaklar çizimdir (herkese açık sayfada gerçek afiş kullanılmaz). */
export const mock = (o: Palette) =>
  `<span class="ph" style="${vars(o)}" aria-hidden="true"><b class="h">Merhaba!</b><span class="m">Bugün ne izlesek?</span><span class="cv"><i class="c1"></i><i class="c2"></i><i class="c3"></i></span><span class="ch"><u class="f">İzliyorum</u><u>Sonra</u></span><span class="cd"><b>Nefesimi tuttum.</b><span><em>♥</em> 24 beğeni</span></span></span>`;

const card = (mode: Mode, o: Palette) =>
  `<label class="o" data-m="${mode}" data-k="${o.key}"><input type="radio" name="${mode}" value="${o.key}"><span class="fr">${mock(o)}</span><span class="n"><strong>${o.key}</strong>${o.name}</span><span class="r"><span class="b"><span></span></span><span class="p"></span></span></label>`;

export const MOCK_CSS = `.ph{display:block;background:var(--bg);color:var(--tx);border-radius:16px;padding:14px 12px;font-size:12px;line-height:1.3}.ph .h{display:block;font:800 19px/1.1 Baslik,sans-serif}.ph .m{color:var(--mu)}
.cv{display:flex;gap:6px;margin:10px 0}.cv i{flex:1;aspect-ratio:2/3;border-radius:6px}.c1{background:radial-gradient(circle at 50% 38%,#FFE1A0 0 22%,#0000 23%),linear-gradient(#E8743B 60%,#7A2E1D 60%)}.c2{background:linear-gradient(135deg,#0000 50%,#F3D7C4 50.5% 62%,#0000 62.5%),#2B6777}.c3{background:repeating-linear-gradient(0deg,#0002 0 3px,#0000 3px 12px),#C9A227}
.ch{display:flex;gap:5px}.ch u{text-decoration:none;font-weight:700;font-size:11px;background:var(--su);border-radius:99px;padding:5px 9px}.ch .f{background:var(--fi);color:var(--ft)}
.cd{display:block;background:var(--su);border:1px solid var(--bo);border-radius:10px;padding:8px 9px;margin-top:10px}.cd b,.cd span{display:block}.cd span{color:var(--mu);font-size:11px;margin-top:2px}.cd em{font-style:normal;color:var(--ac)}`;

const CSS = `@font-face{font-family:Baslik;src:url(/anket/baslik.ttf);font-display:swap}*{box-sizing:border-box;margin:0}[hidden]{display:none!important}
body{background:#F2F2F2;color:#181818;font:16px/1.45 system-ui,sans-serif;padding:28px 16px 130px}main{max-width:760px;margin:auto}h1{font:800 clamp(30px,8vw,44px)/1.05 Baslik,sans-serif;letter-spacing:-.02em;text-wrap:balance}.i{margin-top:10px;color:#4A4A4A;max-width:46ch}
fieldset{border:0;padding:0;margin-top:30px;min-width:0}legend{font:800 24px Baslik,sans-serif;padding:0;margin-bottom:12px}.g{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px 12px}@media(min-width:640px){.g{grid-template-columns:repeat(3,minmax(0,1fr))}}
.o{display:block;cursor:pointer;position:relative}.o input{position:absolute;opacity:0;inset:0}.fr{display:block;border-radius:21px;padding:4px;border:3px solid #0000}.o:hover .fr{border-color:#BDBDBD}.o input:checked~.fr{border-color:#181818}.o input:focus-visible~.fr{outline:3px solid #2563EB;outline-offset:2px}
.n{display:flex;gap:8px;align-items:baseline;padding:6px 7px 0;font-size:14px;line-height:1.25}.n strong{font:800 20px/1 Baslik,sans-serif}.o input:checked~.n{font-weight:700}
.r{display:none;align-items:center;gap:8px;padding:6px 7px 0;font-size:14px;font-weight:700;font-variant-numeric:tabular-nums}.done .r{display:flex}.b{flex:1;height:8px;border-radius:9px;background:#D6D6D6;overflow:hidden}.b span{display:block;height:100%;width:0;background:#181818}
.bar{position:fixed;left:0;right:0;bottom:0;background:#FFF;border-top:1px solid #D6D6D6;padding:12px 16px calc(12px + env(safe-area-inset-bottom))}.bar>div{max-width:760px;margin:auto;display:flex;gap:12px;align-items:center}.bar p{flex:1;font-size:15px}button{font:700 16px system-ui,sans-serif;border:0;border-radius:12px;min-height:48px;padding:0 22px;background:#181818;color:#FFF;cursor:pointer}button:disabled{background:#D6D6D6;color:#5A5A5A;cursor:default}
footer{margin-top:36px;font-size:14px;color:#4A4A4A}footer a{color:inherit;font-weight:700}${MOCK_CSS}`;

// Tarayıcı deposu kapalıysa (gizli sekme) anket yine çalışır; yalnızca önceki oy hatırlanmaz.
const JS = `
const $=(s)=>document.querySelector(s),st=$("#st"),go=$("#go"),sh=$("#sh"),modes=["gece","gunduz"];
let me={};try{me=JSON.parse(localStorage.getItem("momenta.anket"))||{}}catch{}
me.voter=me.voter||([1e7]+-1e3+-4e3+-8e3+-1e11).replace(/[018]/g,c=>(c^crypto.getRandomValues(new Uint8Array(1))[0]&15>>c/4).toString(16));
const pick=(m)=>$("input[name="+m+"]:checked")?.value??null;
const same=()=>modes.every(m=>pick(m)===(me[m]??null));
function sync(){const n=modes.filter(pick).length,voted=me.gece||me.gunduz;
 go.disabled=!n||(voted&&same());go.hidden=!!voted&&same();sh.hidden=!go.hidden;go.textContent=voted?"Oyumu değiştir":"Oy ver";
 if(!voted)st.textContent=n===2?"İkisini de seçtin.":n?"İstersen diğer modu da seç.":"Beğendiğine dokun."}
function show(r){document.body.classList.add("done");
 for(const m of modes){const sum=Object.values(r[m]).reduce((a,b)=>a+b,0);
  document.querySelectorAll("[data-m="+m+"]").forEach(el=>{const v=sum?Math.round(100*r[m][el.dataset.k]/sum):0;el.querySelector(".b span").style.width=v+"%";el.querySelector(".p").textContent="%"+v})}
 st.textContent="Teşekkürler! Toplam "+r.toplam+" oy."}
document.addEventListener("change",sync);
go.addEventListener("click",async()=>{const v={voter:me.voter,gece:pick("gece"),gunduz:pick("gunduz")};go.disabled=true;st.textContent="Gönderiliyor…";
 try{const x=await fetch("/anket/oy",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(v)});if(!x.ok)throw 0;const r=await x.json();me=v;try{localStorage.setItem("momenta.anket",JSON.stringify(me))}catch{}sync();show(r)}
 catch{go.disabled=false;st.textContent="Oyun gönderilemedi. Tekrar dene."}});
sh.addEventListener("click",async()=>{const url=location.origin+"/anket";try{if(navigator.share)await navigator.share({title:document.title,url});else{await navigator.clipboard.writeText(url);st.textContent="Bağlantı kopyalandı."}}catch{}});
modes.forEach(m=>{const e=me[m]&&$("input[name="+m+"][value="+me[m]+"]");if(e)e.checked=true});sync();
if(me.gece||me.gunduz)fetch("/anket/sonuc").then(r=>r.ok?r.json():Promise.reject()).then(show).catch(()=>{});`;

const TITLE = "Momenta'nın rengini sen seç";
const DESC = "İki dokunuşluk anket: gece ve gündüz modu için en beğendiğin rengi işaretle.";

export function renderPage(nonce: string, origin = "https://mymomenta.app"): string {
  return `<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>${TITLE}</title><meta name="description" content="${DESC}"><meta name="robots" content="noindex"><meta property="og:type" content="website"><meta property="og:url" content="${origin}/anket"><meta property="og:title" content="${TITLE}"><meta property="og:description" content="${DESC}"><meta property="og:image" content="${origin}/anket/og.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image"><style>${CSS}</style></head><body><main><h1>${TITLE}</h1><p class="i">Momenta, izlediklerini, okuduklarını ve oynadıklarını tuttuğun uygulama. Yeni görünümüne birlikte karar verelim: her mod için en beğendiğine dokun.</p>${MODES.map(
    (m) =>
      `<fieldset><legend>${m.title}</legend><div class="g">${m.options.map((o) => card(m.id, o)).join("")}</div></fieldset>`,
  ).join(
    "",
  )}<footer>Oylar isimsizdir. Tarayıcında duran rastgele bir numara, oyunu sonradan değiştirebilmen için kullanılır. <a href="/">Momenta'ya göz at</a></footer></main><div class="bar"><div><p id="st" role="status">Beğendiğine dokun.</p><button id="go" type="button" disabled>Oy ver</button><button id="sh" type="button" hidden>Paylaş</button></div></div><script nonce="${nonce}">${JS}</script></body></html>`;
}
