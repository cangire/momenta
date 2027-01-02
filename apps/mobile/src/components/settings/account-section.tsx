import { router } from "expo-router";
import { useState } from "react";
import { Alert } from "react-native";

import { AccountSwitcher } from "@/components/account-switcher";
import { SettingsPage, SettingsSheet } from "@/components/settings/parts";
import { clearCutouts } from "@/lib/cutout";
import { exportMyData, pickBackup, restoreBackup } from "@/lib/data-export";
import { t } from "@/lib/i18n";
import { deleteAccount, ReauthRequiredError } from "@/lib/profile";
import { logError, showError } from "@/lib/report-error";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/providers/auth-provider";

/** Ayarlar → Hesap: profil, şifre, hesap değiştirme, veriler ve en altta geri alınamayan işler. */
export function AccountSection() {
  const { session, signOut } = useAuth();
  const [switching, setSwitching] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [exporting, setExporting] = useState(false);

  async function restoreData() {
    let b;
    try {
      b = await pickBackup();
    } catch {
      Alert.alert(t("restore.badFile"));
      return;
    }
    if (!b) return;
    try {
      const r = await restoreBackup(b);
      Alert.alert(t("restore.doneTitle"), t("restore.doneBody", r));
    } catch {
      Alert.alert(t("restore.failed"), t("settings.tryAgainBody"));
    }
  }

  async function downloadData() {
    setExporting(true);
    try {
      await exportMyData();
    } catch {
      Alert.alert(t("settings.exportFailed"), t("settings.tryAgainBody"));
    } finally {
      setExporting(false);
    }
  }

  function confirmSignOutAll() {
    Alert.alert(t("settings.signOutAll"), t("settings.signOutAllBody"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("settings.signOutAll"),
        style: "destructive",
        onPress: () =>
          void signOut(true).catch((e) => showError(e, "settings.signOutAll", t("settings.signOutAllFailed"))),
      },
    ]);
  }

  function confirmReset() {
    Alert.alert(t("settings.resetAccount"), t("settings.resetBody"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.continue"),
        style: "destructive",
        onPress: () =>
          Alert.alert(t("settings.areYouSure"), t("settings.resetConfirmBody"), [
            { text: t("common.cancel"), style: "cancel" },
            {
              text: t("settings.reset"),
              style: "destructive",
              onPress: async () => {
                setResetting(true);
                const { error } = await supabase.rpc("reset_my_account");
                setResetting(false);
                if (error) Alert.alert(t("settings.resetFailed"), t("settings.tryAgainBody"));
                else
                  Alert.alert(t("settings.resetDone"), t("settings.resetDoneBody"), [
                    { text: t("settings.later"), style: "cancel" },
                    {
                      text: t("settings.pickTaste"),
                      onPress: () => router.push("/genres"),
                    },
                  ]);
              },
            },
          ]),
      },
    ]);
  }

  function confirmDelete() {
    Alert.alert(t("settings.deleteTitle"), t("settings.deleteBody"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.continue"),
        style: "destructive",
        onPress: () =>
          Alert.alert(t("settings.areYouSure"), t("settings.deleteConfirmBody"), [
            { text: t("common.cancel"), style: "cancel" },
            {
              text: t("settings.deleteMine"),
              style: "destructive",
              onPress: async () => {
                setDeleting(true);
                try {
                  await deleteAccount();
                  if (session) await clearCutouts(session.user.id).catch(() => {});
                  await signOut();
                } catch (e) {
                  setDeleting(false);
                  if (e instanceof ReauthRequiredError) {
                    // Çalınan oturumla silinmesin: yakın zamanda giriş yapılmış olmalı.
                    Alert.alert(t("settings.reauthTitle"), t("settings.reauthBody"), [
                      { text: t("common.cancel"), style: "cancel" },
                      { text: t("settings.signOut"), style: "destructive", onPress: () => void signOut() },
                    ]);
                    return;
                  }
                  logError(e, "settings.deleteAccount");
                  Alert.alert(t("settings.deleteFailed"), t("settings.tryAgainBody"));
                }
              },
            },
          ]),
      },
    ]);
  }

  return (
    <>
      <SettingsPage
        groups={[
          [
            { icon: "person-outline", label: t("settings.editProfile"), href: "/profile-edit" },
            { icon: "key-outline", label: t("settings.changePassword"), href: "/new-password" },
            { icon: "people-outline", label: t("settings.switchAccount"), onPress: () => setSwitching(true) },
          ],
          [
            {
              icon: "download-outline",
              label: exporting ? t("settings.exporting") : t("settings.exportData"),
              hint: t("settings.exportHint"),
              onPress: exporting ? undefined : downloadData,
            },
            {
              icon: "cloud-upload-outline",
              label: t("restore.fromBackup"),
              hint: t("restore.hint"),
              onPress: restoreData,
            },
          ],
          [
            {
              icon: "phone-portrait-outline",
              label: t("settings.signOutAll"),
              hint: t("settings.signOutAllHint"),
              onPress: confirmSignOutAll,
            },
          ],
          [
            {
              icon: "refresh-circle-outline",
              label: resetting ? t("settings.resetting") : t("settings.resetAccount"),
              hint: t("settings.resetHint"),
              danger: true,
              onPress: resetting ? undefined : confirmReset,
            },
            {
              icon: "trash-outline",
              label: deleting ? t("settings.deleting") : t("settings.deleteMine"),
              danger: true,
              onPress: deleting ? undefined : confirmDelete,
            },
          ],
        ]}
      />
      <SettingsSheet visible={switching} title={t("settings.accounts")} onClose={() => setSwitching(false)}>
        <AccountSwitcher currentUserId={session?.user.id} onDone={() => setSwitching(false)} />
      </SettingsSheet>
    </>
  );
}
