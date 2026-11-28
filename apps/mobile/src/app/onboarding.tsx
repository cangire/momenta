import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button, ErrorText, TextField } from "@/components/form";
import { colors } from "@/constants/colors";
import { supabase } from "@/lib/supabase";
import { useDebounced } from "@/lib/use-debounced";
import { useAuth } from "@/providers/auth-provider";

const USERNAME_RE = /^[a-z0-9_]{3,24}$/;

export default function OnboardingScreen() {
  const { session, refreshProfile, signOut } = useAuth();
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Anlık denetim: biçim, ayrılmış adlar, alınmış mı.
  const clean = username.trim().replace(/^@/, "").toLowerCase();
  const debounced = useDebounced(clean, 350);
  const [status, setStatus] = useState<{ name: string; value: string } | null>(null);

  useEffect(() => {
    if (debounced.length < 3) return;
    let cancelled = false;
    supabase
      .rpc("username_status", { p: debounced })
      .then(({ data }) => !cancelled && setStatus({ name: debounced, value: String(data ?? "") }));
    return () => {
      cancelled = true;
    };
  }, [debounced]);

  const current = status?.name === clean ? status.value : null;
  const hint =
    clean.length === 0
      ? null
      : !USERNAME_RE.test(clean)
        ? { ok: false, text: "3-24 karakter; yalnızca küçük harf, rakam ve _" }
        : current === "taken"
          ? { ok: false, text: "Bu kullanıcı adı alınmış" }
          : current === "reserved"
            ? { ok: false, text: "Bu kullanıcı adı kullanılamaz" }
            : current === "ok"
              ? { ok: true, text: "Uygun ✓" }
              : null;

  async function save() {
    if (current === "taken" || current === "reserved") {
      setError(current === "taken" ? "Bu kullanıcı adı alınmış." : "Bu kullanıcı adı kullanılamaz.");
      return;
    }
    if (!USERNAME_RE.test(clean)) {
      setError("Kullanıcı adı 3-24 karakter olmalı; sadece küçük harf, rakam ve _ kullanabilirsin.");
      return;
    }
    if (!session) return;
    setLoading(true);
    setError(null);
    const { error } = await supabase.from("profiles").insert({
      id: session.user.id,
      username: clean,
      display_name: displayName.trim() || null,
    });
    setLoading(false);
    if (error) {
      // 23505 = unique ihlali (kullanıcı adı alınmış)
      setError(
        error.code === "23505"
          ? "Bu kullanıcı adı alınmış."
          : error.code === "23514"
            ? "Bu kullanıcı adı kullanılamaz."
            : error.message,
      );
      return;
    }
    await refreshProfile();
  }

  return (
    <SafeAreaView style={styles.container}>
      <Text style={styles.title}>Profilini oluştur</Text>
      <Text style={styles.subtitle}>Arkadaşların seni bu adla bulacak.</Text>
      <View style={styles.form}>
        <TextField
          placeholder="kullanici_adi"
          value={username}
          onChangeText={setUsername}
          maxLength={25}
          autoCapitalize="none"
          autoCorrect={false}
        />
        {hint ? <Text style={[styles.hint, hint.ok && styles.hintOk]}>{hint.text}</Text> : null}
        <TextField
          placeholder="Görünen ad (isteğe bağlı)"
          autoCapitalize="words"
          value={displayName}
          onChangeText={setDisplayName}
        />
        <ErrorText>{error}</ErrorText>
        <Button title="Devam" onPress={save} loading={loading} />
        <Button variant="ghost" title="Çıkış yap" onPress={signOut} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg, padding: 24, justifyContent: "center" },
  title: { color: colors.text, fontSize: 28, fontWeight: "800" },
  subtitle: { color: colors.textMuted, fontSize: 16, marginTop: 8 },
  form: { gap: 12, marginTop: 32 },
  hint: { color: colors.danger, fontSize: 13, marginTop: -6, marginLeft: 4 },
  hintOk: { color: "#22C55E" },
});
