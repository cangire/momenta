import { usePreventRemove } from "expo-router";
import { useState } from "react";

import { ActionMenu } from "@/components/action-menu";
import { t } from "@/lib/i18n";

/**
 * Kaydedilmemiş değişiklik varken geri çıkınca sorar (geri düğmesi, kaydırma, Android geri tuşu; webde sekme kapatma).
 * `guard` ekrana konur. Kaydettikten sonra ekrandan `leave(() => router.back())` ile çıkılır, yoksa yine sorar.
 */
export function useLeaveGuard(dirty: boolean) {
  const [leaving, setLeaving] = useState(false);
  const [blocked, setBlocked] = useState<{ repeat: () => void } | null>(null);
  const disable = usePreventRemove(dirty && !leaving, ({ repeat }) => setBlocked({ repeat }));

  function leave(go: () => void) {
    setLeaving(true);
    disable();
    go();
  }

  const guard = blocked ? (
    <ActionMenu
      title={t("leaveGuard.title")}
      message={t("leaveGuard.body")}
      items={[
        {
          label: t("leaveGuard.leave"),
          icon: "trash-outline",
          destructive: true,
          onPress: () => {
            setLeaving(true);
            blocked.repeat();
          },
        },
      ]}
      cancelLabel={t("leaveGuard.stay")}
      onClose={() => setBlocked(null)}
    />
  ) : null;
  return { guard, leave };
}
