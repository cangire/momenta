import { Platform, Share } from "react-native";

import { supabase } from "@/lib/supabase";

/**
 * "Verilerimi indir" (KVKK / GDPR): sunucu kişinin kendi verilerini JSON olarak hazırlar (export-data), dosya
 * olarak kaydedilip paylaşım menüsüyle (Dosyalar'a kaydet, e-posta…) verilir. Web'de doğrudan indirilir.
 */
export async function exportMyData(): Promise<void> {
  const { data, error } = await supabase.functions.invoke("export-data", {
    body: {},
  });
  if (error) throw error;
  const text = JSON.stringify(data, null, 2);
  const name = `momenta-verilerim-${new Date().toISOString().slice(0, 10)}.json`;

  if (Platform.OS === "web") {
    const url = URL.createObjectURL(
      new Blob([text], { type: "application/json" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
    return;
  }

  const { File, Paths } = await import("expo-file-system");
  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
  file.create();
  file.write(text);
  await Share.share({ url: file.uri, title: name });
}

export type MomentaBackup = {
  format: "momenta-export/1";
  profile: { username?: string; display_name?: string | null } | null;
  data: Record<string, unknown[]>;
};

export type RestoreResult = {
  library: number;
  reviews: number;
  lists: number;
  follows: number;
  people: number;
};

/** "Verilerimi indir" dosyasını seçtirir ve doğrular; iptal edilirse null. */
export async function pickBackup(): Promise<MomentaBackup | null> {
  const DocumentPicker = await import("expo-document-picker");
  const res = await DocumentPicker.getDocumentAsync({
    type: ["application/json", "public.json", "*/*"],
    copyToCacheDirectory: true,
  });
  if (res.canceled || !res.assets?.[0]) return null;
  const asset = res.assets[0];
  let text: string;
  if (Platform.OS === "web") {
    text = await (asset.file
      ? asset.file.text()
      : fetch(asset.uri).then((r) => r.text()));
  } else {
    const { File } = await import("expo-file-system");
    text = await new File(asset.uri).text();
  }
  const parsed = JSON.parse(text) as MomentaBackup;
  if (parsed?.format !== "momenta-export/1" || typeof parsed.data !== "object")
    throw new Error("bad_format");
  return parsed;
}

/** Yedekteki içerik sayısı (kütüphane + listeler), seçince göstermek için. */
export const backupSize = (b: MomentaBackup) => ({
  library: b.data.user_library?.length ?? 0,
  lists: b.data.lists?.length ?? 0,
  follows: b.data.follows?.length ?? 0,
});

/** Kütüphane, puanlar, yorumlar, listeler, takipler geri gelir; var olanların üstüne yazılmaz. */
export async function restoreBackup(b: MomentaBackup): Promise<RestoreResult> {
  const { data, error } = await supabase.rpc("restore_my_data", { p: b });
  if (error) throw error;
  return data as RestoreResult;
}
