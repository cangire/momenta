import { Platform, Share } from "react-native";

import { supabase } from "@/lib/supabase";

/**
 * "Verilerimi indir" (KVKK / GDPR): sunucu kişinin kendi verilerini JSON olarak hazırlar (export-data), dosya
 * olarak kaydedilip paylaşım menüsüyle (Dosyalar'a kaydet, e-posta…) verilir. Web'de doğrudan indirilir.
 */
export async function exportMyData(): Promise<void> {
  const { data, error } = await supabase.functions.invoke("export-data", { body: {} });
  if (error) throw error;
  const text = JSON.stringify(data, null, 2);
  const name = `momenta-verilerim-${new Date().toISOString().slice(0, 10)}.json`;

  if (Platform.OS === "web") {
    const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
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
