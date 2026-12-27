import { ActionMenu } from "@/components/action-menu";
import { t } from "@/lib/i18n";

/** Bitirilmiş dizide geri gidilince: "Bitirmiştin. Tekrar izlemek mi istiyorsun?" Vazgeçince hiçbir şey değişmez. */
export function RewatchMenu({
  ask,
  at,
  onYes,
  onClose,
}: {
  /** Soru; null iken kapalı. */
  ask: string | null;
  at: string;
  onYes: () => void;
  onClose: () => void;
}) {
  return (
    <ActionMenu
      title={ask}
      items={ask ? [{ label: t("episodeProgress.rewatchYes", { at }), icon: "refresh", onPress: onYes }] : []}
      onClose={onClose}
    />
  );
}
