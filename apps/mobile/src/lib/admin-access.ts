import { supabase } from "@/lib/supabase";

/** `setup`: yönetici ama ikinci adım kurulmamış; `code`: bu oturumda kod girilmemiş. Denetim sunucuda (is_admin). */
export type AdminAccess = "none" | "setup" | "code" | "ok";

/** Bağlantı hatasında null. */
export async function getAdminAccess(): Promise<AdminAccess | null> {
  const { data, error } = await supabase.rpc("admin_access");
  return error ? null : (data as AdminAccess);
}

const listeners = new Set<() => void>();
/** Kod girilince / ikinci adım kapanınca haber verir. */
export function onAdminAccessChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
const changed = () => listeners.forEach((fn) => fn());

export type MfaError = "errWrong" | "errRate" | "errOff" | "errOther";
function reason(e: { code?: string; status?: number } | null): MfaError {
  if (e?.code === "mfa_verification_failed" || e?.code === "mfa_challenge_expired") return "errWrong";
  if (e?.status === 429) return "errRate";
  if (e?.code === "mfa_totp_enroll_not_enabled" || e?.code === "mfa_totp_verify_not_enabled") return "errOff";
  return "errOther";
}

export interface Enrollment {
  id: string;
  /** Doğrulama uygulamasını açan otpauth:// adresi. */
  uri: string;
  secret: string;
  /** Web'de telefonla taranacak kod (resim adresi). */
  qr: string;
}

/** Sunucu SVG'yi kodlamadan veriyor; içindeki # işareti resmi yarıda kesmesin. */
export function qrImage(raw: string): string {
  const i = raw.indexOf("<svg");
  return i < 0 ? raw : `data:image/svg+xml;utf-8,${encodeURIComponent(raw.slice(i))}`;
}

/** Kurulumu başlatır. Yarım kalmış eski kurulumlar önce silinir (aynı adla ikincisi açılamıyor). */
export async function startEnrollment(): Promise<Enrollment | MfaError> {
  const { data: list } = await supabase.auth.mfa.listFactors();
  for (const f of list?.all ?? []) {
    if (f.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: f.id });
  }
  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: "totp",
    friendlyName: "Momenta",
    issuer: "Momenta",
  });
  if (error || !data) return reason(error);
  return { id: data.id, uri: data.totp.uri, secret: data.totp.secret, qr: qrImage(data.totp.qr_code) };
}

async function verifiedFactor(): Promise<string | null> {
  const { data } = await supabase.auth.mfa.listFactors();
  return data?.totp[0]?.id ?? null;
}

/** Kodu doğrular; `factorId` yoksa kurulu uygulamanınki. Başarılıysa null döner ve oturum yükselir. */
export async function enterCode(code: string, factorId?: string): Promise<MfaError | null> {
  const id = factorId ?? (await verifiedFactor());
  if (!id) return "errOther";
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: id, code });
  if (error) return reason(error);
  changed();
  return null;
}

/** İkinci adımı kapatır (sunucu bunu yalnızca kod girilmiş oturumda kabul eder). */
export async function removeMfa(): Promise<MfaError | null> {
  const id = await verifiedFactor();
  if (!id) return "errOther";
  const { error } = await supabase.auth.mfa.unenroll({ factorId: id });
  if (error) return reason(error);
  await supabase.auth.refreshSession();
  changed();
  return null;
}
