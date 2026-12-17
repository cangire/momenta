import {
  createElement,
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type Ref,
} from "react";
import { Platform, StyleSheet, View } from "react-native";
import { WebView, type WebViewProps } from "react-native-webview";

// react-native-webview'ın sınıf bileşeni tipleri React 19 ile uyuşmuyor (props: never); tipli sarmalayıcı.
const RNWebView = WebView as unknown as ComponentType<
  WebViewProps & { ref?: Ref<WebView> }
>;

/**
 * YouTube oynatıcı (iframe API): otomatik oynar, döngüde, kontrol çubuğu gizli, sessiz başlar.
 * Video oynatılamazsa (ülkede yasaklı, gömmeye kapalı, silinmiş: hata 100 / 101 / 150 / 152 / 153) `onError` çağrılır.
 */
export function YouTubePlayer({
  videoId,
  muted,
  paused = false,
  playSignal = 0,
  onError,
  onPlayingChange,
  onAutoMuted,
  segment,
  onSegment,
  onTime,
  seekSignal,
  cropChrome = false,
  controls = false,
  captionLang = null,
  standby = false,
  onAutoplayBlocked,
  vertical = false,
  onEnded,
}: {
  videoId: string;
  muted: boolean;
  /** Dışarıdan duraklat / oynat (Reels'te videoya dokununca). */
  paused?: boolean;
  /** Her değiştiğinde "oynat" komutu gönderilir (otomatik oynatma engellendiyse dokununca başlatmak için). */
  playSignal?: number;
  onError?: (code: string) => void;
  onPlayingChange?: (playing: boolean) => void;
  /** Sesli başlatmaya izin verilmediyse sessize geçildi (simge güncellensin). */
  onAutoMuted?: () => void;
  /** Yalnızca bu bölümü döngüde oynat (saniye). Sahne dublajında. */
  segment?: { start: number; end: number } | null;
  /** Bölüm her baştan başladığında (dublaj sesini eşlemek için). */
  onSegment?: () => void;
  /** Oynatma konumu (yaklaşık 4 kez / sn); verilirse bildirilir. */
  onTime?: (seconds: number) => void;
  /** Her değiştiğinde verilen saniyeye atlar (n: aynı konuma yeniden atlamak için sayaç). */
  seekSignal?: { t: number; n: number } | null;
  /**
   * YouTube'un üst şeridini (başlık, kanal simgesi) ve alttaki logoyu kutunun dışında bırak: oynatıcı üstten ve
   * alttan taşacak kadar büyük çizilir, video ortada kalır (16:9 kutularda görüntü kırpılmaz).
   */
  cropChrome?: boolean;
  /**
   * YouTube'un kendi oynatma denetimleri (dokununca duraklat / oynat, ilerleme). Oynatıcının üstüne kendi dokunma
   * katmanımızı koymak YouTube kurallarına aykırı; denetim gereken yerde bu açılır.
   */
  controls?: boolean;
  /**
   * Altyazı dili (ör. "tr"): orijinal dilli fragmanda YouTube'daki altyazıyı bu dilde açar (video o dilde altyazı
   * sunuyorsa). null: altyazı kapalı.
   */
  captionLang?: string | null;
  /**
   * Bekleme: video sessizce yüklenir ve ilk saniyesinde döner (Reels'te sıradaki video önceden hazırlanır; duraklatılmaz,
   * çünkü duraklatılan YouTube videosu oynarken ortada simge kalıyor). false olunca başa sarıp sesle oynar.
   * Beklerken oynuyor / duraklatıldı bildirilmez.
   */
  standby?: boolean;
  /** Bütün denemelere rağmen video kendiliğinden başlamadı (dokunarak başlatılmalı). */
  onAutoplayBlocked?: () => void;
  /** Dikey video (YouTube Shorts): kırpma (cropChrome) bu videoda kapalı, yazılar kesilmesin. */
  vertical?: boolean;
  /** Video sona erdi (verilmezse baştan oynar; Reels'te sıradaki videoya geçilir). Web'de bildirilmez. */
  onEnded?: () => void;
}) {
  // Sayfa yalnızca ilk değerle kurulur (ses değişince yeniden yüklenmesin; sonrası komutla).
  const [initialMuted] = useState(muted);
  // Sayfa ilk videoyla bir kez kurulur; sonraki videolar aynı oynatıcıda açılır (iframe API yeniden yüklenmez,
  // geçişler çok daha hızlı başlar).
  const [initialVideo] = useState(videoId);
  const [initialSegment] = useState(segment ?? null);
  const [reportTime] = useState(!!onTime);
  const [crop] = useState(cropChrome);
  const [initialControls] = useState(controls);
  const [initialVertical] = useState(vertical);
  const [initialCc] = useState(captionLang);
  const [initialStandby] = useState(standby);
  const standbyRef = useRef(standby);
  const segKey = segment
    ? `${segment.start.toFixed(2)}-${segment.end.toFixed(2)}`
    : "";
  const loadedSegRef = useRef(segKey);
  const ref = useRef<WebView>(null);
  const startedRef = useRef(false);
  // Son oynatıcı durumu (3 = yükleniyor): yüklenen video sesli oynatılmayı kabul etmiştir, sessize geçilmez.
  const stateRef = useRef<number | null>(null);
  const readyRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loadedRef = useRef(videoId);

  // iOS sayfanın kendi "oynat" çağrısını yutabiliyor; uygulamadan gönderilen komut ise kabul ediliyor.
  // Oynayana kadar kısa aralıklarla uygulamadan oynat komutu gönder.
  function startKicking() {
    if (standbyRef.current) return;
    if (timerRef.current) clearTimeout(timerRef.current);
    startedRef.current = false;
    stateRef.current = null;
    let n = 0;
    let waited = 0;
    const tick = () => {
      if (startedRef.current) return;
      // Yavaş bağlantıda video yükleniyorsa (3) bekle: deneme sayılmaz (en fazla ~16 sn). Eskiden yükleme 2 sn'yi
      // geçince "ses reddedildi" sanılıp sessize geçiliyordu ve sonraki bütün videolar da sessiz kalıyordu.
      if (stateRef.current === 3 && waited++ < 40) {
        timerRef.current = setTimeout(tick, 400);
        return;
      }
      if (n++ > 14) {
        onAutoplayBlocked?.();
        return;
      }
      // Oynatma hiç başlamıyorsa (iOS sesli otomatik oynatmayı engelleyebilir) birkaç denemeden sonra sessize geç.
      if (n === 6) {
        ref.current?.injectJavaScript("window.__muted=true;true;");
        onAutoMuted?.();
      }
      ref.current?.injectJavaScript(
        "try{if(window.wantPlay&&window.player){if(window.__muted!==false){window.player.mute();}window.player.playVideo();}}catch(e){}true;",
      );
      timerRef.current = setTimeout(tick, 400);
    };
    tick();
  }

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      // Oynatıcı kalktı: "oynuyor" durumu takılı kalmasın.
      onPlayingChange?.(false);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- yalnızca kaldırılırken
    [],
  );

  // Video değişti. Bekleme ↔ etkin geçişinden ÖNCE çalışmalı: kaydırınca ikisi aynı anda değişiyor; önce "oynat"
  // giderse oynatıcı bir an eski videoyu oynatıyordu (başlık yeni, video eski).
  useEffect(() => {
    if (Platform.OS === "web" || loadedRef.current === videoId) return;
    loadedRef.current = videoId;
    // Bekleme durumu yeni değerden: bu oynatıcı aynı anda beklemeye geçiyorsa yeni video görünmeden oynatılmasın.
    ref.current?.injectJavaScript(`tries=0;${syncScript(videoId, standby)}`);
    if (readyRef.current) startKicking();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- yalnızca video değişince
  }, [videoId]);

  // Bekleme ↔ etkin: etkin olunca baştan, istenen sesle oynat (yeniden yüklemeden). Beklemedeki oynatıcı videoyu
  // yalnızca hazırlar (cue), OYNATMAZ: YouTube kuralı görünmeyen / arka plandaki oynatıcıda oynatmayı ve aynı ekranda
  // birden fazla kendiliğinden oynayan oynatıcıyı yasaklıyor.
  useEffect(() => {
    if (Platform.OS === "web" || standbyRef.current === standby) return;
    standbyRef.current = standby;
    if (standby) {
      if (timerRef.current) clearTimeout(timerRef.current);
      ref.current?.injectJavaScript(
        "try{window.__standby=true;window.wantPlay=false;var p=window.player;if(p){p.mute();p.cueVideoById(window.__vid);}}catch(e){}true;",
      );
      onPlayingChange?.(false);
    } else {
      ref.current?.injectJavaScript(
        // Duraklatılmış yerden devam etmek yerine yeniden yükle: YouTube'un duraklat / oynat simgesi 2-3 sn ekranda
        // kalmasın. Video önbellekte olduğu için yine hızlı başlar.
        "try{window.__standby=false;window.wantPlay=true;var p=window.player;if(p){if(window.__muted===false){p.unMute();p.setVolume(100);}if(curVid()&&curVid()!==window.__vid){p.loadVideoById(window.__vid);}else{p.seekTo(0,true);p.playVideo();}window.__ccFor=null;applyCc();setTimeout(function(){try{send('state:'+window.player.getPlayerState());}catch(x){}},250);}}catch(e){}true;",
      );
      if (readyRef.current) startKicking();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- yalnızca bekleme değişince
  }, [standby]);

  useEffect(() => {
    // Beklemedeki oynatıcı sessiz kalır; istenen ses etkin olunca uygulanır.
    if (standbyRef.current) {
      ref.current?.injectJavaScript(`window.__muted=${muted};true;`);
      return;
    }
    ref.current?.injectJavaScript(
      `window.__muted=${muted};try{var p=window.player;if(p){${muted ? "p.mute();" : "p.unMute();p.setVolume(100);"}setTimeout(function(){try{send('log:sound muted='+p.isMuted()+' vol='+p.getVolume()+' state='+p.getPlayerState());}catch(e){}},600);}}catch(e){}true;`,
    );
  }, [muted]);

  useEffect(() => {
    if (standbyRef.current) return;
    ref.current?.injectJavaScript(
      `try{window.wantPlay=${paused ? "false" : "true"};window.player&&window.player.${paused ? "pauseVideo" : "playVideo"}();}catch(e){}true;`,
    );
  }, [paused]);

  // Bölüm değişti (editörde başlangıç / bitiş ayarlandı): yeni bölümün başından oynat.
  useEffect(() => {
    if (Platform.OS === "web" || loadedSegRef.current === segKey) return;
    loadedSegRef.current = segKey;
    const seg = segment ? `{s:${segment.start},e:${segment.end}}` : "null";
    ref.current?.injectJavaScript(
      `try{window.__seg=${seg};window.__segStarted=false;var p=window.player;if(p&&window.__seg){p.seekTo(window.__seg.s,true);p.playVideo();}}catch(e){}true;`,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- yalnızca bölüm değişince
  }, [segKey]);

  useEffect(() => {
    if (!seekSignal) return;
    ref.current?.injectJavaScript(
      `try{var p=window.player;if(p){p.seekTo(${seekSignal.t},true);window.wantPlay=true;p.playVideo();if(window.__seg){window.__segStarted=true;window.__segAt=Date.now();send('seg');}}}catch(e){}true;`,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- yalnızca komut değişince
  }, [seekSignal?.n]);

  // Dikey videoda kırpmayı kapat (sayfa yeniden kurulmadan).
  useEffect(() => {
    if (!crop) return;
    ref.current?.injectJavaScript(
      `try{document.body.classList.toggle('nocrop',${vertical});}catch(e){}true;`,
    );
  }, [crop, vertical]);

  // Altyazı dili değişti (fragman dili seçildi): oynatıcıda aç / kapat.
  useEffect(() => {
    ref.current?.injectJavaScript(
      `try{window.__cc=${captionLang ? `'${captionLang}'` : "null"};window.__ccFor=null;applyCc();}catch(e){}true;`,
    );
  }, [captionLang]);

  useEffect(() => {
    if (playSignal === 0 || standbyRef.current) return;
    ref.current?.injectJavaScript(
      "try{window.wantPlay=true;window.player&&window.player.playVideo();}catch(e){}true;",
    );
  }, [playSignal]);

  if (Platform.OS === "web") {
    // Web'de önceden yükleme yok (tarayıcı otomatik oynatmayı zaten hızlı başlatıyor).
    if (standby) return null;
    const src =
      `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&mute=${muted ? 1 : 0}&playsinline=1&fs=0&controls=${controls ? 1 : 0}` +
      `&loop=1&playlist=${videoId}&modestbranding=1&rel=0` +
      (segment
        ? `&start=${Math.floor(segment.start)}&end=${Math.ceil(segment.end)}`
        : "") +
      (captionLang ? `&cc_load_policy=1&cc_lang_pref=${captionLang}` : "");
    return createElement("iframe", {
      src,
      style: { border: 0, width: "100%", height: "100%" },
      allow: "autoplay; encrypted-media; picture-in-picture",
    });
  }

  const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}#p,iframe{position:absolute;top:0;left:0;width:100%;height:100%;border:0}${crop ? "#p,iframe{top:-72px;height:calc(100% + 144px)}body.nocrop #p,body.nocrop iframe{top:0;height:100%}" : ""}</style>
</head><body${initialVertical ? ' class="nocrop"' : ""}><div id="p"></div>
<script>
function send(m){if(window.ReactNativeWebView){window.ReactNativeWebView.postMessage(m);}}
window.wantPlay=true;window.__muted=${initialMuted};window.__vid='${initialVideo}';
window.__cc=${initialCc ? `'${initialCc}'` : "null"};window.__ccFor=null;
window.__standby=${initialStandby};
// Altyazı: her video oynamaya başlayınca bir kez uygulanır (yeni videoda YouTube ayarı sıfırlayabiliyor).
function applyCc(){ var p=window.player; if(!p||!p.setOption) return; try{
  if(window.__cc){ p.loadModule('captions'); p.setOption('captions','track',{languageCode:window.__cc}); }
  else { p.unloadModule('captions'); } window.__ccFor=window.__vid; }catch(e){} }
window.__seg=${initialSegment ? `{s:${initialSegment.start},e:${initialSegment.end}}` : "null"};window.__segStarted=false;
// Bölüm döngüsü ve konum bildirimi.
setInterval(function(){ var p=window.player; if(!p||!p.getCurrentTime) return; try{
  // Ekrandaki oynatıcı istenenden farklı videoyu oynatıyor / yüklüyorsa (kaybolan komut): istenene geç.
  var st=p.getPlayerState(); if(!window.__standby&&(st===1||st===3)&&curVid()&&curVid()!==window.__vid){ p.loadVideoById(window.__vid); return; }
  var t=p.getCurrentTime();
  ${reportTime ? "send('time:'+t.toFixed(2));" : ""}
  // Başa sardıktan sonra konum birkaç tur eski kalabiliyor: 800 ms bekle (yoksa ses art arda baştan başlıyor, cızırtı).
  if(window.__seg && p.getPlayerState()===1 && Date.now()-(window.__segAt||0)>800 && (t>=window.__seg.e || t<window.__seg.s-1)){ window.__segAt=Date.now(); p.seekTo(window.__seg.s,true); send('seg'); }
}catch(e){} },250);
// Oynatıcının gerçekte yüklü videosu (uygulamanın istediğiyle karşılaştırmak için).
function curVid(){ try{ var d=window.player&&window.player.getVideoData&&window.player.getVideoData(); return (d&&d.video_id)||''; }catch(e){ return ''; } }
// Uygulamanın istediği videoya eşitle: oynatıcı hazır olmadan gönderilen komut kaybolmuş olabilir.
function sync(v,sb){ window.__vid=v; window.__standby=sb; window.wantPlay=!sb; var p=window.player; if(!p||!p.loadVideoById) return;
  if(curVid()!==v){ if(sb){ p.mute(); p.cueVideoById(v); } else { p.loadVideoById(v); } } }
var tries=0;
// iOS bazen ilk otomatik oynatmayı yutuyor: başlamadıysa birkaç kez daha dene.
function kick(){ if(window.__standby||!window.player||!window.wantPlay||tries>15) return; tries++;
  try{ var s=window.player.getPlayerState(); send('log:kick '+tries+' state '+s);
    if(s!==1&&s!==3){ if(window.__muted!==false) window.player.mute(); window.player.playVideo(); setTimeout(kick,800);} }catch(e){} }
// fs:0 (belgelenmiş parametre): YouTube yan çevrilince videoyu iOS'un kendi tam ekranına alıyordu (kaydırma, düğmeler
// kayboluyordu). Tam ekran uygulamanın kendi görünümüyle; YouTube denetimleri yine görünür.
function onYouTubeIframeAPIReady(){
  window.player=new YT.Player('p',{
    videoId:window.__vid,
    host:'https://www.youtube-nocookie.com',
    playerVars:{autoplay:${initialStandby ? 0 : 1},mute:${initialMuted ? 1 : 0},playsinline:1,fs:0,controls:${initialControls ? 1 : 0},modestbranding:1,rel:0,origin:'https://app.momenta.mobile'${initialCc ? `,cc_load_policy:1,cc_lang_pref:'${initialCc}'` : ""}},
    events:{
      onReady:function(e){if(curVid()&&curVid()!==window.__vid){if(window.__standby){e.target.cueVideoById(window.__vid);}else{e.target.loadVideoById(window.__vid);}}if(window.__muted===false&&!window.__standby){e.target.unMute();e.target.setVolume(100);}else{e.target.mute();}if(window.__seg){e.target.seekTo(window.__seg.s,true);}if(!window.__standby){e.target.playVideo();}send('ready');setTimeout(kick,500);},
      onStateChange:function(e){
        // Beklemede: video yalnızca hazırlanır (cue); hiçbir durumda oynatılmaz.
        if(window.__standby){ return; }
        send('state:'+e.data+':'+curVid());
        if(e.data===1&&window.__ccFor!==window.__vid){applyCc();}
        if(e.data===1&&window.__seg&&!window.__segStarted){window.__segStarted=true;window.__segAt=Date.now();send('seg');}
        if(e.data===0){try{e.target.seekTo(window.__seg?window.__seg.s:0,true);e.target.playVideo();if(window.__seg)send('seg');}catch(x){}}},
      onError:function(e){send('error:'+e.data);}
    }
  });
}
</script>
<script src="https://www.youtube.com/iframe_api" onerror="send('error:api')"></script>
</body></html>`;

  return (
    // Oynatıcıya her zaman dokunulabilir: YouTube'un bağlantıları (başlık, logo) ve denetimleri çalışmalı.
    <View style={StyleSheet.absoluteFill}>
      <RNWebView
        ref={ref}
        // YouTube kuralı (Required Minimum Functionality): WebView'deki oynatıcı uygulamayı Referer ile tanıtmalı,
        // biçim "https://" + paket kimliği (app.json bundleIdentifier).
        source={{ html, baseUrl: "https://app.momenta.mobile" }}
        style={styles.web}
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        allowsFullscreenVideo={false}
        scrollEnabled={false}
        bounces={false}
        javaScriptEnabled
        originWhitelist={["*"]}
        onMessage={(e) => {
          const msg = e.nativeEvent.data;
          if (msg.startsWith("time:")) {
            onTime?.(Number(msg.slice(5)));
            return;
          }
          if (msg === "seg") {
            onSegment?.();
            return;
          }
          // Geliştirmede oynatıcı durumu Metro günlüğüne düşsün (telefondaki sorunları görmek için).
          if (__DEV__) console.log(`[reels ${loadedRef.current}] ${msg}`);
          if (msg.startsWith("log:")) return;
          if (msg.startsWith("error:")) {
            onError?.(msg.slice(6) === "api" ? "api" : "embed");
            return;
          }
          if (msg === "ready") {
            readyRef.current = true;
            // Hazır olmadan gönderilen video komutu kaybolmuş olabilir: istenen videoya eşitle.
            ref.current?.injectJavaScript(syncScript(loadedRef.current, standbyRef.current));
            startKicking();
            return;
          }
          if (msg.startsWith("state:") && !standbyRef.current) {
            // 1 = oynuyor, 2 = duraklatıldı, -1 / 5 = başlamadı. Sonrası: oynatıcıda gerçekten yüklü video.
            const [stRaw, actual] = msg.slice(6).split(":");
            const st = Number(stRaw);
            stateRef.current = st;
            // Ekrandaki oynatıcı eski videoyu oynatıyor (başlık yenisini gösterirken): istenen videoyu aç.
            // Yüklenirken (3) de yakalanır: eski video oynamaya başlamadan.
            if ((st === 1 || st === 3) && isStaleVideo(actual, loadedRef.current)) {
              ref.current?.injectJavaScript(syncScript(loadedRef.current, false));
              return;
            }
            if (st === 1) {
              startedRef.current = true;
              onPlayingChange?.(true);
            } else if (st === 2 || st === -1 || st === 5) onPlayingChange?.(false);
            else if (st === 0) onEnded?.();
          }
        }}
      />
    </View>
  );
}

/** Oynatıcıda yüklü video istenenden farklı mı? (Bilinmiyorsa farklı sayılmaz.) */
export function isStaleVideo(actual: string | undefined, wanted: string): boolean {
  return !!actual && actual !== wanted;
}

/** Sayfadaki sync(): oynatıcıyı istenen videoya ve bekleme durumuna eşitler. */
export function syncScript(videoId: string, standby: boolean): string {
  return `try{sync('${videoId.replace(/[^\w-]/g, "")}',${standby});}catch(e){}true;`;
}

const styles = StyleSheet.create({
  web: { flex: 1, backgroundColor: "#000" },
});
