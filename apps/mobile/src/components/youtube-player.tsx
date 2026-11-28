import { createElement, useEffect, useRef, type ComponentType, type Ref } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { WebView, type WebViewProps } from "react-native-webview";

// react-native-webview'ın sınıf bileşeni tipleri React 19 ile uyuşmuyor (props: never); tipli sarmalayıcı.
const RNWebView = WebView as unknown as ComponentType<WebViewProps & { ref?: Ref<WebView> }>;

/**
 * YouTube oynatıcı (gömülü, otomatik oynar, döngüde, kontrol çubuğu gizli). Sessiz başlar; `muted` değişince
 * video yeniden yüklenmeden ses açılır / kapanır (YouTube iframe API komutu).
 */
export function YouTubePlayer({ videoId, muted }: { videoId: string; muted: boolean }) {
  const ref = useRef<WebView>(null);

  useEffect(() => {
    const cmd = JSON.stringify({ event: "command", func: muted ? "mute" : "unMute", args: [] });
    ref.current?.injectJavaScript(
      `(function(){var f=document.querySelector('iframe');if(f&&f.contentWindow){f.contentWindow.postMessage(${JSON.stringify(cmd)},'*');}})();true;`,
    );
  }, [muted]);

  const src =
    `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&mute=1&playsinline=1&controls=0&loop=1` +
    `&playlist=${videoId}&modestbranding=1&rel=0&enablejsapi=1&origin=https://momenta.app`;

  if (Platform.OS === "web") {
    return createElement("iframe", {
      src: src.replace("mute=1", muted ? "mute=1" : "mute=0"),
      style: { border: 0, width: "100%", height: "100%" },
      allow: "autoplay; encrypted-media; picture-in-picture",
    });
  }

  const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}
iframe{position:absolute;top:0;left:0;width:100%;height:100%;border:0}</style></head>
<body><iframe src="${src}" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen
referrerpolicy="strict-origin-when-cross-origin"></iframe></body></html>`;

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
      />
    </View>
  );
}

const styles = StyleSheet.create({
  web: { flex: 1, backgroundColor: "#000" },
});
