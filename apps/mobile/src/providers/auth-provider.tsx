import type { Session } from "@supabase/supabase-js";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

import { setHiddenCache } from "@/lib/hidden-cache";
import { supabase } from "@/lib/supabase";

export interface Profile {
  id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  country: string;
  is_supporter: boolean;
  /** İlgilenmediği türler (arama, keşif, öneri ve raflarda gizlenir). */
  hidden_types: string[];
  /**
   * Yaş aralığı (13 yaş sınırı): null = henüz doğrulanmadı, undefined = sunucudan okunamadı (kapı gösterilmez).
   * Doğum tarihi tutulmaz; ayrı ve yalnızca sahibinin okuyabildiği age_checks tablosunda.
   */
  age_band?: "13+" | "under13" | null;
}

interface AuthState {
  /** İlk oturum kontrolü bitene kadar true. */
  loading: boolean;
  session: Session | null;
  /** Oturum var ama kullanıcı adı seçilmemişse null. */
  profile: Profile | null;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
  /**
   * Hesap eklerken: mevcut oturum kapatılmadan giriş ekranı gösterilir (kapatmak sunucuda yenileme anahtarını
   * iptal ediyor, sonra o hesaba geri dönülemiyordu). Yeni hesapla giriş yapılınca ya da vazgeçilince biter.
   */
  addingAccount: boolean;
  setAddingAccount: (v: boolean) => void;
}

const AuthContext = createContext<AuthState | null>(null);

async function fetchProfile(userId: string): Promise<Profile | null> {
  // Herkese açık sütunlar tablodan, kişisel tercihler (ülke, gizlenen türler) yalnızca sahibine dönen RPC'den.
  const [{ data: pub, error }, priv] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, username, display_name, avatar_url, is_supporter")
      .eq("id", userId)
      .maybeSingle(),
    supabase.rpc("my_profile_private"),
  ]);
  if (error) console.warn("Profil alınamadı:", error.message);
  const own = ((priv.data as { country: string | null; hidden_types: string[] | null }[] | null) ?? [])[0];
  const data = pub ? { ...pub, country: own?.country ?? "TR", hidden_types: own?.hidden_types ?? [] } : null;
  setHiddenCache(data?.hidden_types);
  if (!data) return null;
  const age = await supabase.from("age_checks").select("band").eq("user_id", userId).maybeSingle();
  return { ...data, age_band: age.error ? undefined : ((age.data?.band as Profile["age_band"]) ?? null) };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  // Profili yüklenmiş kullanıcının kimliği: oturum yeni bir kullanıcıya geçince profil gelene kadar "yükleniyor"
  // sayılır (yoksa giriş anında kısa süre "profil yok" sanılıp hesap oluşturma ekranı görünüyordu).
  const [profileFor, setProfileFor] = useState<string | null>(null);
  const [addingAccount, setAddingAccount] = useState(false);

  useEffect(() => {
    // Oturum değişikliklerini dinle (giriş, çıkış, token yenileme).
    // İlk olay (INITIAL_SESSION) kayıtlı oturumu getirir.
    const { data } = supabase.auth.onAuthStateChange((event, next) => {
      setSession(next);
      if (event === "SIGNED_IN" || event === "SIGNED_OUT") setAddingAccount(false);
      if (!next) {
        setProfile(null);
        setProfileFor(null);
        setLoading(false);
        return;
      }
      // Supabase, callback içinde başka bir supabase çağrısını beklemeyi önermiyor;
      // bu yüzden profili bir sonraki tick'te çekiyoruz.
      setTimeout(async () => {
        const p = await fetchProfile(next.user.id);
        setProfile(p);
        setProfileFor(next.user.id);
        setLoading(false);
        // Hesap değiştirme için bu hesabı (güncel yenileme anahtarıyla) cihazda hatırla.
        if (p && next.refresh_token) {
          const { rememberAccount } = await import("@/lib/accounts");
          rememberAccount({
            userId: p.id,
            username: p.username,
            displayName: p.display_name,
            avatarUrl: p.avatar_url,
            refreshToken: next.refresh_token,
          }).catch(() => {});
        }
      }, 0);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const refreshProfile = useCallback(async () => {
    if (session) setProfile(await fetchProfile(session.user.id));
  }, [session]);

  const signOut = useCallback(async () => {
    // Önce bu cihazın bildirim kaydını sil (oturum açıkken RLS izin veriyor).
    const { unregisterPush } = await import("@/lib/push");
    await unregisterPush();
    // Çıkış yapılan hesap kayıtlı hesaplardan da düşer.
    const current = (await supabase.auth.getSession()).data.session?.user.id;
    if (current) {
      const { forgetAccount } = await import("@/lib/accounts");
      await forgetAccount(current).catch(() => {});
    }
    await supabase.auth.signOut();
  }, []);

  return (
    <AuthContext.Provider
      value={{
        loading: loading || (session !== null && profileFor !== session.user.id),
        session,
        profile,
        refreshProfile,
        signOut,
        addingAccount,
        setAddingAccount,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth, AuthProvider içinde kullanılmalı");
  return ctx;
}
