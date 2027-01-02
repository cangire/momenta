import { ActionMenu } from "@/components/action-menu";
import { t } from "@/lib/i18n";

/**
 * Geri gidilince sorulur. Bitirilmişte: "Bitirmiştin. Tekrar izlemek mi istiyorsun?" Yarıda kalmışta: "Yeniden mi
 * izliyorsun?" (geldiği yer saklanır) ya da yalnızca yerini düzeltir. Vazgeçince hiçbir şey değişmez.
 */
export function RewatchMenu({
  ask,
  at,
  from,
  onYes,
  onFix,
  onClose,
}: {
  /** Soru; null iken kapalı. */
  ask: string | null;
  at: string;
  /** Yarıda kalmışta geldiği yer. */
  from?: string | null;
  onYes: () => void;
  /** Yarıda kalmışta "Hayır, yerimi düzeltiyorum". */
  onFix?: () => void;
  onClose: () => void;
}) {
  const fix = onFix ? [{ label: t("episodeProgress.restartNo"), icon: "create-outline" as const, onPress: onFix }] : [];
  return (
    <ActionMenu
      title={ask}
      message={from ? t("episodeProgress.restartBody", { at: from }) : undefined}
      items={ask ? [{ label: t("episodeProgress.rewatchYes", { at }), icon: "refresh", onPress: onYes }, ...fix] : []}
      onClose={onClose}
    />
  );
}
