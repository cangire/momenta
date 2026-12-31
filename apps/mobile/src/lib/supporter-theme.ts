import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";

import { supabase } from "@/lib/supabase";

export const THEME_CHOICES = ["auto", "winter", "spring", "summer", "autumn", "off"] as const;
export type ThemeChoice = (typeof THEME_CHOICES)[number];
export type Season = "winter" | "spring" | "summer" | "autumn" | "newyear";

/** Zemin rengi iki temada da okunur kalsın diye yarı saydam; ilk emoji destekçi etiketinde de görünür. */
export const SEASONS: Record<Season, { tint: string; line: string; emojis: readonly [string, string, string] }> = {
  winter: { tint: "rgba(96, 165, 250, 0.16)", line: "rgba(96, 165, 250, 0.45)", emojis: ["❄️", "☃️", "🧣"] },
  spring: { tint: "rgba(244, 114, 182, 0.15)", line: "rgba(244, 114, 182, 0.45)", emojis: ["🌸", "🌷", "🦋"] },
  summer: { tint: "rgba(250, 204, 21, 0.14)", line: "rgba(250, 204, 21, 0.45)", emojis: ["☀️", "🌊", "🍉"] },
  autumn: { tint: "rgba(249, 115, 22, 0.15)", line: "rgba(249, 115, 22, 0.45)", emojis: ["🍂", "🍁", "🌰"] },
  newyear: { tint: "rgba(34, 197, 94, 0.14)", line: "rgba(239, 68, 68, 0.45)", emojis: ["🎄", "✨", "🎁"] },
};

/** Tarihe göre mevsim; 20 Aralık - 5 Ocak yılbaşı. */
export function seasonOf(date: Date): Season {
  const month = date.getMonth() + 1;
  const day = date.getDate();
  if ((month === 12 && day >= 20) || (month === 1 && day <= 5)) return "newyear";
  if (month === 12 || month <= 2) return "winter";
  if (month <= 5) return "spring";
  if (month <= 8) return "summer";
  return "autumn";
}

export function resolveTheme(choice: ThemeChoice, date = new Date()): Season | null {
  if (choice === "off") return null;
  return choice === "auto" ? seasonOf(date) : choice;
}

/** Tercih; sunucuda henüz yoksa ya da okunamazsa null (tema gösterilmez). */
export async function getThemeChoice(userId: string): Promise<ThemeChoice | null> {
  const { data, error } = await supabase.from("profiles").select("supporter_theme").eq("id", userId).maybeSingle();
  if (error) return null;
  return (data as { supporter_theme: ThemeChoice } | null)?.supporter_theme ?? null;
}

export async function setThemeChoice(userId: string, choice: ThemeChoice) {
  const { error } = await supabase.from("profiles").update({ supporter_theme: choice }).eq("id", userId);
  if (error) throw error;
}

/** Profil başlığının mevsimi; destekçi değilse null. */
export function useSupporterSeason(userId: string | undefined, isSupporter: boolean | undefined): Season | null {
  const [state, setState] = useState<{ userId: string; season: Season | null } | null>(null);
  useFocusEffect(
    useCallback(() => {
      if (!userId || !isSupporter) return;
      let cancelled = false;
      getThemeChoice(userId).then(
        (choice) => !cancelled && setState({ userId, season: choice ? resolveTheme(choice) : null }),
      );
      return () => {
        cancelled = true;
      };
    }, [userId, isSupporter]),
  );
  return isSupporter && state?.userId === userId ? state!.season : null;
}
