import { createElement, useEffect, useRef, type ComponentType, type Ref } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { WebView, type WebViewProps } from "react-native-webview";

// react-native-webview'ın sınıf bileşeni tipleri React 19 ile uyuşmuyor (props: never); tipli sarmalayıcı.
const RNWebView = WebView as unknown as ComponentType<WebViewProps & { ref?: Ref<WebView> }>;

/**
 * Sayfaya eklenen betik: YouTube gömme sayfasındaki <video> öğesini bulur, sessiz ve satır içi oynatır,
 * durumunu (oynuyor / durdu) ve hatayı (ülkede yasak, gömmeye kapalı: .ytp-error) uygulamaya bildirir.
 */
const INJECTED = `(function(){
  function send(m){ if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(m); }
  window.wantPlay = true;
  var tries = 0, wired = false;
  function setup(){
    var v = document.querySelector('video');
    if (!v) { if (tries++ < 60) return setTimeout(setup, 250); return send('error:novideo'); }
    window.__v = v;
    if (!wired) {
      wired = true;
      v.setAttribute('playsinline', ''); v.setAttribute('webkit-playsinline', '');
      v.addEventListener('playing', function(){ send('state:1'); });
      v.addEventListener('pause', function(){ send('state:2'); });
      v.addEventListener('ended', function(){ try { v.currentTime = 0; v.play(); } catch(e){} });
    }
    if (window.__muted !== false) v.muted = true;
    if (window.wantPlay) { var p = v.play(); if (p && p.catch) p.catch(function(){ setTimeout(setup, 600); }); }
  }
  setup();
  var reported = false;
  new MutationObserver(function(){
    if (!reported && document.querySelector('.ytp-error')) { reported = true; send('error:embed'); }
  }).observe(document.documentElement, { childList: true, subtree: true });
})(); true;`;

/**
 * YouTube oynatıcı: otomatik ve sessiz başlar, döngüde, kontrol çubuğu gizli.
 * Telefonda YouTube'un gömme sayfası doğrudan açılır (iOS'ta en güvenilir otomatik oynatma) ve <video> yönetilir.
 * Oynatılamazsa (ülkede yasaklı, gömmeye kapalı, silinmiş) `onError` çağrılır.
 */
export function YouTubePlayer({
  videoId,
  muted,
  paused = false,
  playSignal = 0,
  onError,
  onPlayingChange,
}: {
  videoId: string;
  muted: boolean;
  /** Dışarıdan duraklat / oynat (Reels'te videoya dokununca). */
  paused?: boolean;
  /** Her değiştiğinde "oynat" komutu gönderilir. */
  playSignal?: number;
  onError?: (code: string) => void;
  onPlayingChange?: (playing: boolean) => void;
}) {
  const ref = useRef<WebView>(null);

  useEffect(() => {
    ref.current?.injectJavaScript(
      `window.__muted=${muted};try{var v=window.__v;if(v){v.muted=${muted};if(!${muted}){v.volume=1;}}}catch(e){}true;`,
    );
  }, [muted]);

  useEffect(() => {
    ref.current?.injectJavaScript(
      `window.wantPlay=${!paused};try{var v=window.__v;if(v){${paused ? "v.pause();" : "v.play();"}}}catch(e){}true;`,
    );
  }, [paused]);

  useEffect(() => {
    if (playSignal === 0) return;
    ref.current?.injectJavaScript("window.wantPlay=true;try{window.__v&&window.__v.play();}catch(e){}true;");
  }, [playSignal]);

  const src =
    `https://www.youtube.com/embed/${videoId}?autoplay=1&mute=1&playsinline=1&controls=0&loop=1` +
    `&playlist=${videoId}&modestbranding=1&rel=0&iv_load_policy=3&fs=0&disablekb=1`;

  if (Platform.OS === "web") {
    return createElement("iframe", {
      src: src.replace("mute=1", muted ? "mute=1" : "mute=0"),
      style: { border: 0, width: "100%", height: "100%" },
      allow: "autoplay; encrypted-media; picture-in-picture",
    });
  }

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <RNWebView
        ref={ref}
        // YouTube gömmeler bir yönlendiren (Referer) istiyor; yoksa "video oynatıcı yapılandırma hatası" verebiliyor.
        source={{ uri: src, headers: { Referer: "https://momenta.app/" } }}
        style={styles.web}
        injectedJavaScript={INJECTED}
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        allowsFullscreenVideo={false}
        scrollEnabled={false}
        bounces={false}
        javaScriptEnabled
        originWhitelist={["*"]}
        onMessage={(e) => {
          const msg = e.nativeEvent.data;
          if (msg.startsWith("error:")) onError?.(msg.slice(6));
          else if (msg === "state:1") onPlayingChange?.(true);
          else if (msg === "state:2") onPlayingChange?.(false);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  web: { flex: 1, backgroundColor: "#000" },
});
