import { NativeModules, Platform, TurboModuleRegistry } from "react-native";

import { t } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";

/**
 * Sesli sohbet (LiveKit) yalnızca yeni derlemelerde var. Eski derlemede LiveKit paketlerini içe aktarmak uygulamayı
 * çökertir: önce bununla kontrol et, ekranı dinamik yükle.
 */
export const voiceAvailable =
  // Web: tarayıcıda LiveKit'in JavaScript istemcisi (voice-room-view.web.tsx).
  Platform.OS === "web" ||
  (!!NativeModules.LivekitReactNativeModule &&
    !!(NativeModules.LKRNWebRTCModule ?? TurboModuleRegistry.get("LKRNWebRTCModule")));

let registered = false;
/** LiveKit'in WebRTC küresellerini bir kez kaydet (odaya girmeden önce). */
export async function ensureVoiceGlobals() {
  if (Platform.OS === "web" || !voiceAvailable || registered) return;
  const { registerGlobals } = await import("@livekit/react-native");
  registerGlobals();
  registered = true;
}

export type VoiceKind = "group" | "dm";

/**
 * Bu cihazda şu an bağlı olunan oda. Aynı oda için ikinci bir ekran açılırsa (bildirime ya da arama ekranındaki
 * uygulama tuşuna dokununca) aynı hesapla ikinci kez bağlanılır, sunucu da ilk bağlantıyı düşürür: önlemek için.
 */
let activeRoom: string | null = null;
export const roomKey = (kind: VoiceKind, id: string) => `${kind}:${id}`;
export const getActiveRoom = () => activeRoom;
export function setActiveRoom(key: string | null) {
  activeRoom = key;
}

export interface VoicePerson {
  id: string;
  name: string;
  avatarUrl: string | null;
}

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke<T & { error?: string }>("voice", { body });
  if (error || !data) {
    let msg = t("voiceLib.connectFailed");
    try {
      const ctx = (error as { context?: Response } | null)?.context;
      const j = ctx ? await ctx.json() : null;
      if (j?.error) msg = j.error;
    } catch {
      // yok say
    }
    throw new Error(msg);
  }
  return data;
}

/** Odada kimler var (katılmadan). */
export async function getVoiceStatus(kind: VoiceKind, id: string): Promise<VoicePerson[]> {
  const r = await call<{ participants: VoicePerson[] }>({ action: "status", kind, id });
  return r.participants ?? [];
}

/** Odaya giriş anahtarı (oda boşsa diğerlerine davet bildirimi gider). */
export async function joinVoice(
  kind: VoiceKind,
  id: string,
): Promise<{ url: string; token: string; title: string | null; participants: VoicePerson[] }> {
  return call({ action: "join", kind, id });
}

/** Odadan çıkış: kimse kalmadıysa arama biter (geçmişte süre, birebirde cevapsız arama bildirimi). */
export function leaveVoice(kind: VoiceKind, id: string) {
  call({ action: "leave", kind, id }).catch(() => {});
}

export interface VoiceCall {
  id: string;
  callerId: string;
  callerName: string;
  startedAt: string;
  answeredAt: string | null;
  endedAt: string | null;
}

/** Bu kişiyle / gruptaki son aramalar. */
export async function getCallHistory(kind: VoiceKind, id: string): Promise<VoiceCall[]> {
  const r = await call<{ calls: VoiceCall[] }>({ action: "history", kind, id });
  return r.calls ?? [];
}
