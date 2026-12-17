import type { AlertButton } from "react-native";

/**
 * react-native-web'de `Alert.alert` hiçbir şey yapmaz: webde onay pencereleri (çıkış yap, sil…) açılmaz, düğmeler
 * boşa basar. Webde tarayıcının kendi pencereleriyle karşılanır:
 * - düğmesiz / tek düğme → `window.alert`, sonra düğmenin işi;
 * - bir iptal + bir eylem → `window.confirm` (Tamam = eylem, İptal = iptal);
 * - iptal stili yoksa ilk düğme iptal sayılır (ör. "Tamam" / "Gruba git");
 * - birden çok eylem → eylemler sırayla sorulur ("Sil?" → hayır → "Arşivle?"), ilk onaylanan çalışır.
 */
type Dialogs = { alert: (m: string) => void; confirm: (m: string) => boolean };

export function webAlert(
  title: string,
  message?: string,
  buttons?: AlertButton[],
  dialogs: Dialogs = window as unknown as Dialogs,
): void {
  const text = [title, message].filter(Boolean).join("\n\n");
  const list = buttons ?? [];
  if (list.length <= 1) {
    dialogs.alert(text);
    list[0]?.onPress?.();
    return;
  }
  const explicit = list.find((b) => b.style === "cancel");
  const cancel = explicit ?? list[0];
  const actions = list.filter((b) => b !== cancel);
  if (actions.length === 1) {
    if (dialogs.confirm(text)) actions[0].onPress?.();
    else cancel.onPress?.();
    return;
  }
  for (const a of actions) {
    if (dialogs.confirm(`${text}\n\n${a.text ?? ""}?`)) {
      a.onPress?.();
      return;
    }
  }
  cancel.onPress?.();
}

/** Webde `Alert.alert`'i bir kez değiştir (uygulama açılışında). */
export function installWebAlert(alert: { alert: unknown }) {
  alert.alert = (title: string, message?: string, buttons?: AlertButton[]) => webAlert(title, message, buttons);
}
