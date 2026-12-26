import type { LibraryItem } from "@momenta/shared";
import { requireOptionalNativeModule } from "expo";
import { useEffect } from "react";
import { AppState, Platform } from "react-native";

import { type CalendarEvent, dayTitle, getMyCalendar } from "@/lib/calendar";
import { t } from "@/lib/i18n";
import { listInProgress } from "@/lib/library";
import { isSteppable, progressLabel } from "@/lib/progress";
import { logError } from "@/lib/report-error";
import { mediaTypeLabels } from "@/lib/labels";
import type { MomentaWidgetProps, WidgetRow } from "@/widgets/widget-props";

/**
 * Ana ekran widget'ını uygulamadaki veriyle günceller. Widget yerel modülü yalnızca yeni derlemelerde var; eski
 * derlemede (ve web'de) hiçbir şey yapılmaz, widget modülü de içe aktarılmaz (aksi hâlde "Cannot find native module"
 * ile uygulama açılmaz).
 */
export const widgetAvailable = Platform.OS !== "web" && !!requireOptionalNativeModule("ExpoWidgets");

const MAX_CURRENT = 5;
const MAX_UPCOMING = 3;
const MIN_GAP_MS = 5 * 60_000;

export function widgetStrings(): MomentaWidgetProps["strings"] {
  return {
    current: t("common.widget.current"),
    upcoming: t("common.widget.upcoming"),
    empty: t("common.widget.empty"),
    signedOut: t("common.widget.signedOut"),
  };
}

/** Devam edenler (ilerlemeyle) ve bugünden sonraki çıkışlar → widget verisi. */
export function buildWidgetProps(
  inProgress: LibraryItem[],
  events: CalendarEvent[],
  now = new Date(),
): MomentaWidgetProps {
  const types = mediaTypeLabels();
  const current: WidgetRow[] = inProgress.slice(0, MAX_CURRENT).map((i) => {
    // Dizi, anime, manga…: "S2 · B5"; kitap: "Sayfa 155"; film, oyun: türü.
    const steps = (isSteppable(i.media.type, i.track) || i.media.type === "book") && !!i.progress?.episode;
    return {
      id: i.media.id,
      title: i.media.title,
      detail: steps ? progressLabel(i.media.type, i.track, i.progress) : types[i.media.type],
    };
  });
  // Yerel gün (gece yarısından sonra UTC tarihi bir gün geride kalmasın).
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const seen = new Set<string>();
  const upcoming: WidgetRow[] = [];
  for (const e of [...events].sort((a, b) => a.date.localeCompare(b.date))) {
    if (e.date < today || seen.has(e.mediaId)) continue;
    seen.add(e.mediaId);
    upcoming.push({ id: `${e.mediaId}:${e.date}`, title: e.title, detail: dayTitle(e.date, now) });
    if (upcoming.length >= MAX_UPCOMING) break;
  }
  return { signedIn: true, current, upcoming, strings: widgetStrings() };
}

let lastSync = 0;

/** Widget'ı günceller (en fazla 5 dakikada bir; `force` ile hemen). Oturum yoksa "giriş yap" gösterir. */
export async function syncWidget(userId: string | null, force = false): Promise<void> {
  if (!widgetAvailable) return;
  if (!force && Date.now() - lastSync < MIN_GAP_MS) return;
  lastSync = Date.now();
  try {
    const { default: MomentaWidget } = await import("@/widgets/momenta-widget");
    if (!userId) {
      MomentaWidget.updateSnapshot({ signedIn: false, current: [], upcoming: [], strings: widgetStrings() });
      return;
    }
    const [inProgress, events] = await Promise.all([
      listInProgress(userId, MAX_CURRENT),
      getMyCalendar().catch(() => [] as CalendarEvent[]),
    ]);
    MomentaWidget.updateSnapshot(buildWidgetProps(inProgress, events));
  } catch (e) {
    lastSync = 0;
    logError(e, "widget.sync");
  }
}

/**
 * Kök düzende: oturum değişince hemen, uygulama arka plana geçerken (kullanıcı ana ekrana dönerken) güncelle.
 * `undefined`: oturum henüz yükleniyor, bir şey yapma.
 */
export function useWidgetSync(userId: string | null | undefined) {
  useEffect(() => {
    if (!widgetAvailable || userId === undefined) return;
    void syncWidget(userId, true);
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "background") void syncWidget(userId);
    });
    return () => sub.remove();
  }, [userId]);
}
