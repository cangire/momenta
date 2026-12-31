import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useRef, useState } from "react";

/**
 * Yarım kalan yazılar (gönderi, mesaj): yanlışlıkla geri çıkınca ya da uygulama kapanınca kaybolmasın. Yalnızca bu
 * cihazda durur, hesaba göre ayrılır, gönderilince ve çıkışta silinir; iki haftadan eskisi geri gelmez.
 */
const PREFIX = "momenta.draft.v1:";
const MAX_AGE_MS = 14 * 24 * 60 * 60_000;

export const draftKey = (userId: string, name: string) => `${PREFIX}${userId}:${name}`;

export async function loadDraft(key: string): Promise<string> {
  try {
    const d = JSON.parse((await AsyncStorage.getItem(key)) ?? "null") as { text: string; at: number } | null;
    return d && Date.now() - d.at < MAX_AGE_MS ? d.text : "";
  } catch {
    return "";
  }
}

// Yazmalar sırayla: her harfte yazılır, eski bir yazma yenisinin üstüne düşmesin.
let queue: Promise<void> = Promise.resolve();

/** Boş metin taslağı siler. */
export function saveDraft(key: string, text: string): Promise<void> {
  queue = queue.then(() =>
    (text.trim()
      ? AsyncStorage.setItem(key, JSON.stringify({ text, at: Date.now() }))
      : AsyncStorage.removeItem(key)
    ).catch(() => {}),
  );
  return queue;
}

/** Çıkışta: bu cihazdaki bütün taslaklar. */
export function clearDrafts(): Promise<void> {
  queue = queue.then(async () => {
    const keys = await AsyncStorage.getAllKeys().catch(() => [] as readonly string[]);
    await Promise.all(keys.filter((k) => k.startsWith(PREFIX)).map((k) => AsyncStorage.removeItem(k).catch(() => {})));
  });
  return queue;
}

/**
 * Yazı alanını taslağa bağlar. `key` null ise (henüz bilinmiyor ya da taslak istenmiyor) hiçbir şey yapmaz. Taslak
 * yalnızca alan boşken geri konur; o sırada yazılmış olan ezilmez. Geri konduysa true döner.
 */
export function useDraft(key: string | null, value: string, restore: (text: string) => void): boolean {
  const [restoredFor, setRestoredFor] = useState<string | null>(null);
  const latest = useRef({ value, restore });
  const ready = useRef<string | null>(null);

  // Taslak okunmadan kaydetme: boş alan, saklanan yazıyı silerdi.
  useEffect(() => {
    latest.current = { value, restore };
    if (key && ready.current === key) void saveDraft(key, value);
  }, [key, value, restore]);

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    void loadDraft(key).then((text) => {
      if (cancelled) return;
      ready.current = key;
      const now = latest.current;
      if (now.value) void saveDraft(key, now.value);
      else if (text) {
        now.restore(text);
        setRestoredFor(key);
      }
    });
    return () => {
      cancelled = true;
      ready.current = null;
    };
  }, [key]);

  return key !== null && restoredFor === key;
}
