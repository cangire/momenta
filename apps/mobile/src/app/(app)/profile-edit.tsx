import * as ImagePicker from "expo-image-picker";
import { router } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useLeaveGuard } from "@/components/leave-guard";
import { Button, ErrorText, TextField } from "@/components/form";
import { PersonAvatar } from "@/components/people-row";
import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { HEADER_SPACE } from "@/constants/layout";
import { updateProfile, uploadAvatar } from "@/lib/profile";
import { useAuth } from "@/providers/auth-provider";
import { t } from "@/lib/i18n";

export default function ProfileEditScreen() {
  const { session, profile, refreshProfile } = useAuth();
  const userId = session?.user.id;
  const [displayName, setDisplayName] = useState(profile?.display_name ?? "");
  const [avatarUrl, setAvatarUrl] = useState(profile?.avatar_url ?? null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { guard, leave } = useLeaveGuard(
    !!profile && (displayName !== (profile.display_name ?? "") || avatarUrl !== profile.avatar_url),
  );

  async function pickAvatar() {
    if (!userId) return;
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.7,
    });
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    setUploading(true);
    setError(null);
    try {
      const url = await uploadAvatar(userId, asset.uri, asset.mimeType ?? "image/jpeg");
      setAvatarUrl(url);
    } catch {
      setError(t("profileEdit.uploadFailed"));
    } finally {
      setUploading(false);
    }
  }

  async function save() {
    if (!userId) return;
    setSaving(true);
    setError(null);
    try {
      await updateProfile(userId, { display_name: displayName.trim() || null, avatar_url: avatarUrl });
      await refreshProfile();
      leave(() => router.back());
    } catch {
      setError(t("profileEdit.saveFailed"));
      setSaving(false);
    }
  }

  if (!profile) return null;

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <View style={styles.avatarBlock}>
        <Pressable onPress={pickAvatar} disabled={uploading} accessibilityLabel={t("common.a11y.changePhoto")}>
          <PersonAvatar name={displayName || profile.username} photoUrl={avatarUrl} size={110} />
          {uploading ? (
            <View style={styles.overlay}>
              <ActivityIndicator color={colors.onImage} />
            </View>
          ) : null}
        </Pressable>
        <Pressable onPress={pickAvatar} disabled={uploading} hitSlop={6}>
          <Text style={styles.change}>{t("profileEdit.changePhoto")}</Text>
        </Pressable>
        {avatarUrl ? (
          <Pressable onPress={() => setAvatarUrl(null)} hitSlop={6}>
            <Text style={styles.remove}>{t("profileEdit.removePhoto")}</Text>
          </Pressable>
        ) : null}
      </View>

      <Text style={styles.label}>{t("profileEdit.displayName")}</Text>
      <TextField
        value={displayName}
        onChangeText={setDisplayName}
        placeholder={profile.username}
        autoCapitalize="words"
        maxLength={40}
      />
      <Text style={styles.hint}>{t("profileEdit.yourUsername", { username: profile.username })}</Text>

      <ErrorText>{error}</ErrorText>
      <View style={styles.actions}>
        <Button title={t("common.save")} onPress={save} loading={saving} />
      </View>
      {guard}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg, padding: 20, paddingTop: HEADER_SPACE + 10 },
  avatarBlock: { alignItems: "center", gap: 10, marginBottom: 24 },
  overlay: {
    position: "absolute",
    inset: 0,
    borderRadius: 55,
    backgroundColor: "rgba(0,0,0,0.5)",
    alignItems: "center",
    justifyContent: "center",
  },
  change: { color: colors.accent, fontSize: 15, fontWeight: "700" },
  remove: { color: colors.textMuted, fontSize: 13 },
  label: { color: colors.textMuted, fontSize: 13, fontWeight: "600", marginBottom: 6 },
  hint: { color: colors.textMuted, fontSize: 12, marginTop: 6 },
  actions: { marginTop: 24 },
});
