import type { Session } from "@supabase/supabase-js";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

import { setHiddenCache } from "@/lib/hidden-cache";
import { clearCachedFeed } from "@/lib/feed-cache";
import { loadCachedProfile, saveCachedProfile } from "@/lib/profile-cache";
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
  /** Yalnızca bu cihazda çıkış; `everywhere` ile hesabın bütün cihazlardaki oturumları kapanır (olmazsa hata fırlatır). */
  signOut: (everywhere?: boolean) => Promise<void>;
  /**
   * Hesap eklerken: mevcut oturum kapatılmadan giriş ekranı gösterilir (kapatmak sunucuda yenileme anahtarını
   * iptal ediyor, sonra o hesaba geri dönülemiyordu). Yeni hesapla giriş yapılınca ya da vazgeçilince biter.
   */
  addingAccount: boolean;
  setAddingAccount: (v: boolean) => void;
}

const AuthContext = createContext<AuthState | null>(null);

/** Profil; ağ hatasında `undefined` (bilinmiyor: önbellekteki kalır), profil yoksa null. */
export async function fetchProfile(userId: string): Promise<Profile | null | undefined> {
  // Herkese açık sütunlar tablodan, kişisel tercihler (ülke, gizlenen türler) yalnızca sahibine dönen RPC'den;
  // yaş kaydı da aynı anda (açılışı bekleten art arda istekler yerine tek tur).
  const [{ data: pub, error }, priv, age] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, username, display_name, avatar_url, is_supporter")
      .eq("id", userId)
      .maybeSingle(),
    supabase.rpc("my_profile_private"),
    supabase.from("age_checks").select("band").eq("user_id", userId).maybeSingle(),
  ]);
  if (error) {
    console.warn("Profil alınamadı:", error.message);
    return undefined;
  }
  const own = ((priv.data as { country: string | null; hidden_types: string[] | null }[] | null) ?? [])[0];
  // YEREL DENEME: destekçi görünümü (yalnızca try/ dalında).
  const data = pub ? { ...pub, is_supporter: true, country: own?.country ?? "TR", hidden_types: own?.hidden_types ?? [] } : null;
  setHiddenCache(data?.hidden_types);
  if (!data) return null;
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
        saveCachedProfile(null);
        setProfile(null);
        setProfileFor(null);
        setLoading(false);
        return;
      }
      // Supabase, callback içinde başka bir supabase çağrısını beklemeyi önermiyor;
      // bu yüzden profili bir sonraki tick'te çekiyoruz.
      setTimeout(async () => {
        const uid = next.user.id;
        // Önce cihazdaki son profil: varsa uygulama sunucuyu beklemeden açılır.
        const cached = await loadCachedProfile(uid);
        if (cached) {
          setHiddenCache(cached.hidden_types);
          setProfile(cached);
          setProfileFor(uid);
          setLoading(false);
        }
        const fresh = await fetchProfile(uid);
        // Ağ hatası: önbellekteki profil kalır (yoksa eskisi gibi profilsiz sayılır).
        const p = fresh === undefined ? (cached ?? null) : fresh;
        if (fresh !== undefined) saveCachedProfile(fresh);
        setProfile(p);
        setProfileFor(uid);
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
    if (!session) return;
    const fresh = await fetchProfile(session.user.id);
    if (fresh === undefined) return;
    saveCachedProfile(fresh);
    setProfile(fresh);
  }, [session]);

  const signOut = useCallback(async (everywhere = false) => {
    if (everywhere) {
      // Kayıtlar önce silinir (oturum açıkken RLS izin veriyor); çıkış olmazsa cihazlar açılışta yeniden kaydolur.
      const userId = (await supabase.auth.getSession()).data.session?.user.id;
      const { forgetPushDevices } = await import("@/lib/push");
      if (userId) await forgetPushDevices(userId, "all");
      const { error } = await supabase.auth.signOut({ scope: "global" });
      if (error) throw error;
      const { forgetAccount } = await import("@/lib/accounts");
      if (userId) await forgetAccount(userId).catch(() => {});
      const { clearDrafts } = await import("@/lib/drafts");
      await clearDrafts();
      return;
    }
    const { clearDrafts } = await import("@/lib/drafts");
    await clearDrafts();
    const { clearReactionUse } = await import("@/lib/reaction-use");
    await clearReactionUse();
    // Önce bu cihazın bildirim kaydını sil (oturum açıkken RLS izin veriyor).
    const { unregisterPush } = await import("@/lib/push");
    await unregisterPush();
    // Çıkış yapılan hesap kayıtlı hesaplardan da düşer.
    const current = (await supabase.auth.getSession()).data.session?.user.id;
    if (current) {
      const { forgetAccount } = await import("@/lib/accounts");
      await forgetAccount(current).catch(() => {});
    }
    await clearCachedFeed();
    // Kapsam açıkça "local": varsayılanı bütün cihazlardaki oturumları kapatıyordu.
    await supabase.auth.signOut({ scope: "local" });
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
