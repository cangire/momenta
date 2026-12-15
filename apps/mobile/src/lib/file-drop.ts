import { useEffect, useEffectEvent, useState } from "react";
import { Platform } from "react-native";

/** Sürüklenip bırakılan dosya: DocumentPicker'ın web'de verdiği biçimde (uri + name + File). */
export interface DroppedFile {
  uri: string;
  name: string;
  file: File;
}

/** Sürüklenen şey dosya mı (metin / bağlantı sürüklemesi sayılmaz)? */
export const hasFiles = (dt: DataTransfer | null) => !!dt && Array.from(dt.types ?? []).includes("Files");

/** Bırakılan ilk dosya (yoksa null). */
export function droppedFile(dt: DataTransfer | null): DroppedFile | null {
  const file = dt?.files?.[0];
  if (!file) return null;
  return { uri: URL.createObjectURL(file), name: file.name, file };
}

/**
 * Web: dosya pencereye sürüklenip bırakılınca `onFile` çağrılır (Dosya seç ile aynı işleyiş). Sürükleme sürerken
 * true döner (ekranda "bırak" katmanı göstermek için). Telefonda etkisiz.
 */
export function useFileDrop(onFile: (f: DroppedFile) => void, enabled = true): boolean {
  const [dragging, setDragging] = useState(false);
  // Her çizimde yeni işleyici gelse de dinleyiciler yeniden kurulmasın (kurulursa sürükleme sayacı sıfırlanıyor).
  const handleFile = useEffectEvent(onFile);

  useEffect(() => {
    if (Platform.OS !== "web" || !enabled || typeof window === "undefined") return;
    // dragenter / dragleave her alt öğede tetiklenir: sayaçla pencereden gerçekten çıkıldığını anla.
    let depth = 0;
    const enter = (e: DragEvent) => {
      if (!hasFiles(e.dataTransfer)) return;
      e.preventDefault();
      depth++;
      setDragging(true);
    };
    const over = (e: DragEvent) => {
      // Varsayılan davranış (tarayıcının dosyayı açması) engellenmezse drop gelmez.
      if (hasFiles(e.dataTransfer)) e.preventDefault();
    };
    const leave = (e: DragEvent) => {
      if (!hasFiles(e.dataTransfer)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDragging(false);
    };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e.dataTransfer)) return;
      e.preventDefault();
      depth = 0;
      setDragging(false);
      const f = droppedFile(e.dataTransfer);
      if (f) handleFile(f);
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragover", over);
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragover", over);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("drop", drop);
    };
  }, [enabled]);

  return enabled && dragging;
}
