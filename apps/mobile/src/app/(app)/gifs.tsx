import { router, useLocalSearchParams } from "expo-router";
import { StyleSheet, View } from "react-native";

import { KlipyGrid } from "@/components/klipy-grid";
import { colors } from "@/constants/colors";
import { klipyCustomerId } from "@/lib/klipy";
import { useAuth } from "@/providers/auth-provider";

/**
 * GIF'ler: trend GIF'ler ve arama (KLIPY). Seçilen GIF meme editörüne gider; üstüne yazı eklenip (istenirse bir içeriğe
 * bağlanıp) akışta paylaşılır. İçerik sayfasından gelinirse arama içeriğin adıyla başlar ve meme ona bağlanır.
 */
export default function GifsScreen() {
  const { mediaId, title } = useLocalSearchParams<{ mediaId?: string; title?: string }>();
  const { session } = useAuth();
  const customerId = klipyCustomerId(session?.user.id ?? "guest");

  return (
    <View style={styles.container}>
      <KlipyGrid
        kind="gifs"
        customerId={customerId}
        initialQuery={title ?? ""}
        onPick={(item, q) =>
          router.push({
            pathname: "/meme-new",
            params: {
              gifSlug: item.slug,
              gifUrl: item.full.url,
              gifAspect: String(item.full.width / Math.max(1, item.full.height)),
              gifQuery: q,
              ...(mediaId ? { mediaId, title: title ?? "" } : {}),
            },
          })
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
});
