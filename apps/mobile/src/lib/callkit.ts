import { requireOptionalNativeModule } from "expo";
import { router } from "expo-router";
import { Platform } from "react-native";

import { supabase } from "@/lib/supabase";
import { getActiveRoom, roomKey } from "@/lib/voice";

/**
 * iOS'ta birebir sesli sohbet telefon araması gibi: VoIP push (PushKit) uygulama kapalıyken bile sistem arama ekranını
 * açar (CallKit); "Cevapla"ya basınca odaya otomatik girilir, kapatınca çıkılır. Yerel modül: modules/momenta-call.
 * Eski derlemelerde modül yoksa hiçbir şey yapmaz (çağrılar normal bildirim olarak gelir).
 */
type CallInfo = { uuid: string; kind?: string; id?: string; callerName?: string; callerId?: string };

interface MomentaCallModule {
  register(): string | null;
  takePending(): { type: string; body: CallInfo }[];
  startCall(uuid: string, handle: string, name: string, info: Record<string, string>): void;
  reportConnected(uuid: string): void;
  endCall(uuid: string): void;
  addListener(event: string, cb: (body: CallInfo & { token?: string; muted?: boolean }) => void): { remove(): void };
}

const native = Platform.OS === "ios" ? requireOptionalNativeModule<MomentaCallModule>("MomentaCall") : null;
export const callkitAvailable = !!native;

/** Kapat'a basılınca açık sesli oda kapansın: ekran bu dinleyiciyi kaydeder. */
const endListeners = new Set<(uuid: string) => void>();
export function onCallEnded(cb: (uuid: string) => void): () => void {
  endListeners.add(cb);
  return () => endListeners.delete(cb);
}

/** Bu oturumda cevaplanmış aramalar (aynı olay iki kez gelirse bir kez açılsın). */
const answered = new Set<string>();

function openAnswered(info: CallInfo) {
  if (!info.uuid || answered.has(info.uuid) || info.kind !== "dm" || !info.id) return;
  answered.add(info.uuid);
  // Bu kişiyle oda zaten açıksa yeni ekran açma.
  if (getActiveRoom() === roomKey("dm", info.id)) return;
  router.push({
    pathname: "/voice",
    params: { kind: "dm", id: info.id, name: info.callerName ?? "", auto: "1", call: info.uuid },
  });
}

async function saveToken(token: string) {
  // Geliştirme derlemeleri Apple'ın test sunucusunu kullanır.
  await supabase.rpc("save_voip_token", { p_token: token, p_sandbox: __DEV__ }).then(
    () => {},
    () => {},
  );
}

/** Giriş yapılınca: VoIP anahtarını kaydet, arama olaylarını dinle, uygulama kapalıyken cevaplanan aramayı aç. */
export function initCallKit(): () => void {
  if (!native) return () => {};
  const subs = [
    native.addListener("voipToken", (e) => e.token && saveToken(e.token)),
    native.addListener("answerCall", (e) => openAnswered(e)),
    native.addListener("endCall", (e) => endListeners.forEach((cb) => cb(e.uuid))),
  ];
  const token = native.register();
  if (token) saveToken(token);
  for (const p of native.takePending()) {
    if (p.type === "answerCall") openAnswered(p.body);
    else if (p.type === "endCall") endListeners.forEach((cb) => cb(p.body.uuid));
  }
  return () => subs.forEach((s) => s.remove());
}

/** Rastgele UUID (v4); CallKit arama kimliği için. */
function uuidV4(): string {
  const h = "0123456789ABCDEF";
  let out = "";
  for (let i = 0; i < 36; i++) {
    if (i === 8 || i === 13 || i === 18 || i === 23) out += "-";
    else if (i === 14) out += "4";
    else if (i === 19) out += h[8 + Math.floor(Math.random() * 4)];
    else out += h[Math.floor(Math.random() * 16)];
  }
  return out;
}

/** Giden birebir arama: sistem arama göstergesine düşsün (kilit ekranı, Dynamic Island). Kimliği döner. */
export function startSystemCall(calleeId: string, name: string): string | null {
  if (!native) return null;
  const uuid = uuidV4();
  native.startCall(uuid, calleeId, name, { uuid, kind: "dm", id: calleeId, callerName: name });
  return uuid;
}

export function reportCallConnected(uuid: string | null | undefined) {
  if (native && uuid) native.reportConnected(uuid);
}

export function endSystemCall(uuid: string | null | undefined) {
  if (native && uuid) native.endCall(uuid);
}
