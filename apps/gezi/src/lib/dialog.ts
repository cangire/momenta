import { Alert, Platform } from "react-native";

/** Silme onayı. Alert.alert web'de çalışmadığı için orada tarayıcının penceresi kullanılır. */
export function confirmDelete(title: string, message: string, onYes: () => void) {
  if (Platform.OS === "web") {
    if (window.confirm(`${title}\n${message}`)) onYes();
    return;
  }
  Alert.alert(title, message, [
    { text: "Vazgeç", style: "cancel" },
    { text: "Sil", style: "destructive", onPress: onYes },
  ]);
}

export function notify(title: string, message: string) {
  if (Platform.OS === "web") window.alert(`${title}\n${message}`);
  else Alert.alert(title, message);
}
