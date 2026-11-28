import { createElement, useEffect, useRef, type ComponentType, type Ref } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { WebView, type WebViewProps } from "react-native-webview";

// react-native-webview'ın sınıf bileşeni tipleri React 19 ile uyuşmuyor (props: never); tipli sarmalayıcı.
const RNWebView = WebView as unknown as ComponentType<WebViewProps & { ref?: Ref<WebView> }>;

/**
 * YouTube oynatıcı (iframe API): otomatik oynar, döngüde, kontrol çubuğu gizli, sessiz başlar.
 * Video oynatılamazsa (ülkede yasaklı, gömmeye kapalı, silinmiş: hata 100 / 101 / 150 / 152 / 153) `onError` çağrılır.
 */
export function YouTubePlayer({
  videoId,
  muted,
  onError,
}: {
  videoId: string;
  muted: boolean;
  onError?: (code: string) => void;
}) {
  const ref = useRef<WebView>(null);

  useEffect(() => {
    ref.current?.injectJavaScript(`try{window.player&&window.player.${muted ? "mute" : "unMute"}();}catch(e){}true;`);
  }, [muted]);

  if (Platform.OS === "web") {
    const src =
      `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&mute=${muted ? 1 : 0}&playsinline=1&controls=0` +
      `&loop=1&playlist=${videoId}&modestbranding=1&rel=0`;
    return createElement("iframe", {
      src,
      style: { border: 0, width: "100%", height: "100%" },
      allow: "autoplay; encrypted-media; picture-in-picture",
    });
  }

  const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}#p,iframe{position:absolute;top:0;left:0;width:100%;height:100%;border:0}</style>
</head><body><div id="p"></div>
<script>
function send(m){if(window.ReactNativeWebView){window.ReactNativeWebView.postMessage(m);}}
function onYouTubeIframeAPIReady(){
  window.player=new YT.Player('p',{
    videoId:'${videoId}',
    host:'https://www.youtube-nocookie.com',
    playerVars:{autoplay:1,mute:1,playsinline:1,controls:0,loop:1,playlist:'${videoId}',modestbranding:1,rel:0,origin:'https://momenta.app'},
    events:{
      onReady:function(e){e.target.mute();e.target.playVideo();send('ready');},
      onError:function(e){send('error:'+e.data);}
    }
  });
}
</script>
<script src="https://www.youtube.com/iframe_api" onerror="send('error:api')"></script>
</body></html>`;

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <RNWebView
        ref={ref}
        source={{ html, baseUrl: "https://momenta.app" }}
        style={styles.web}
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        scrollEnabled={false}
        bounces={false}
        javaScriptEnabled
        originWhitelist={["*"]}
        onMessage={(e) => {
          const msg = e.nativeEvent.data;
          if (msg.startsWith("error:")) onError?.(msg.slice(6));
          else if (msg === "ready" && !muted) {
            ref.current?.injectJavaScript("try{window.player&&window.player.unMute();}catch(e){}true;");
          }
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  web: { flex: 1, backgroundColor: "#000" },
});
