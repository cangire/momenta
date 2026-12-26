import { type LibraryEntry, type LibraryStatus, type MediaType } from "@momenta/shared";
import { useState } from "react";
import { Alert } from "react-native";

import { ActionMenu, type ActionItem } from "@/components/action-menu";
import { ListPickerSheet } from "@/components/add-to-list-button";
import { tap } from "@/lib/haptics";
import { t } from "@/lib/i18n";
import { libraryStatusLabel } from "@/lib/labels";
import { getLibraryEntry, removeLibraryEntry, saveLibraryEntry } from "@/lib/library";
import { notSuggest } from "@/lib/not-suggested";
import { showError } from "@/lib/report-error";
import { trackEvent } from "@/lib/usage";
import { useAuth } from "@/providers/auth-provider";

const MAIN_STATUSES: LibraryStatus[] = ["planned", "in_progress", "completed"];
const CHANNEL_STATUSES: LibraryStatus[] = ["planned", "in_progress"];

/** Menünün hedefi: kütüphaneye eklenebilen içerik (arama sonucu, kütüphane kartı, liste öğesi…). */
export interface MediaMenuTarget {
  id: string;
  type: MediaType;
  title: string;
  /** YouTube kanalında durumlar "Takip etmek istiyorum / Takip ediyorum". */
  ytKind?: string | null;
}

/**
 * Başlık kartlarında basılı tutunca açılan menü (sayfaya girmeden):
 * İzleyeceğim / İzliyorum / İzledim (türüne göre), devam edende Bıraktım, Listeye ekle, Kütüphaneden çıkar.
 * Seçili durumun yanında ✓ görünür. Değişiklik olunca `onChanged` çağrılır (ör. kütüphane yeniden okunsun).
 * `suggested`: öneri gösteren ekranlarda "Bunu bana önerme" de çıkar.
 */
export function useMediaMenu(onChanged?: () => void, { suggested = false }: { suggested?: boolean } = {}) {
  const { session } = useAuth();
  const myId = session?.user.id;
  // entry: undefined = henüz okunuyor, null = kütüphanede yok.
  const [state, setState] = useState<{
    target: MediaMenuTarget;
    entry: LibraryEntry | null | undefined;
    extra: ActionItem[];
  } | null>(null);
  const [listFor, setListFor] = useState<MediaMenuTarget | null>(null);

  /** `extra`: ekrana özgü ek seçenekler (ör. aramada "Seç"), en sona eklenir. */
  function open(target: MediaMenuTarget, extra: ActionItem[] = []) {
    if (!myId) return;
    tap();
    trackEvent("action:menu.media");
    setState({ target, entry: undefined, extra });
    getLibraryEntry(myId, target.id)
      .catch(() => null)
      .then((entry) => setState((cur) => (cur && cur.target === target ? { ...cur, entry } : cur)));
  }

  function run(job: Promise<void>) {
    job.then(() => onChanged?.()).catch(() => Alert.alert(t("libraryControls.saveFailed")));
  }

  function items(): ActionItem[] {
    if (!state || !myId) return [];
    const { target, entry } = state;
    const owned = entry?.owned ?? false;
    const statuses = target.type === "youtube" && target.ytKind === "channel" ? CHANNEL_STATUSES : MAIN_STATUSES;
    const sub = target.ytKind === "channel" ? "channel" : null;
    const list: ActionItem[] = statuses.map((s) => {
      const selected = entry?.status === s;
      return {
        label: libraryStatusLabel(target.type, s, sub),
        icon: selected ? "checkmark-circle" : "ellipse-outline",
        onPress: () => {
          tap();
          if (selected) {
            // Detay sayfasındaki gibi: seçili duruma tekrar basmak kaydı kaldırır; sahip olunan "sırada" kalır.
            run(
              owned && s !== "planned"
                ? saveLibraryEntry(myId, target.id, { status: "planned", rating: null })
                : removeLibraryEntry(myId, target.id),
            );
            return;
          }
          run(
            saveLibraryEntry(myId, target.id, {
              status: s,
              // "İstek listesi"nde puan anlamsız; diğerlerinde mevcut puanı koru.
              rating: s === "planned" ? null : (entry?.rating ?? null),
            }),
          );
        },
      };
    });
    if (entry?.status === "in_progress" && sub !== "channel") {
      list.push({
        label: t("libraryControls.markDropped"),
        icon: "pause-circle-outline",
        onPress: () => run(saveLibraryEntry(myId, target.id, { status: "dropped", rating: entry.rating })),
      });
    }
    list.push({
      label: t("addToList.title"),
      icon: "list",
      onPress: () => setListFor(target),
    });
    if (entry) {
      list.push({
        label: t("libraryControls.removeFromLibrary"),
        icon: "trash-outline",
        destructive: true,
        onPress: () => run(removeLibraryEntry(myId, target.id)),
      });
    }
    if (suggested) {
      list.push({
        label: t("notSuggested.action"),
        icon: "eye-off-outline",
        onPress: () => {
          trackEvent("action:not-suggested");
          notSuggest(myId, { id: target.id, title: target.title }).catch((e) =>
            showError(e, "notSuggested.add", t("notSuggested.failed")),
          );
        },
      });
    }
    return [...list, ...state.extra];
  }

  const menu = (
    <>
      <ActionMenu title={state ? state.target.title : null} items={items()} onClose={() => setState(null)} />
      <ListPickerSheet
        mediaId={listFor?.id ?? ""}
        title={listFor?.title ?? ""}
        open={listFor !== null}
        onClose={() => setListFor(null)}
      />
    </>
  );
  return { open, menu };
}
