// Web: yeni bir web yayınından sonra açık kalmış sekme, eski sayfa dosyasını (ör. kvkk-<eski özet>.js) ister; dosya
// artık yok, sunucu HTML döndürür ve sayfa açılmaz ("Unexpected token '<'", "Requiring unknown module"). Bu hata
// görülünce sayfa bir kez yenilenir: güncel sürüm yüklenir, kullanıcı gittiği adreste kalır. Döngüye girmemek için
// 30 saniyede en fazla bir yenileme.

const STALE_PATTERNS = [
  /Unexpected token '<'/,
  /Requiring unknown module/,
  /Loading (CSS )?chunk [\w-]+ failed/i,
  /ChunkLoadError/,
  /Failed to fetch dynamically imported module/i,
  /Importing a module script failed/i,
];

export const RELOAD_KEY = "momenta:stale-reload";
const RELOAD_GAP_MS = 30_000;

export function isStaleBundleError(error: unknown): boolean {
  const text =
    typeof error === "string"
      ? error
      : error && typeof error === "object"
        ? `${(error as { name?: string }).name ?? ""}: ${(error as { message?: string }).message ?? ""}`
        : "";
  return STALE_PATTERNS.some((p) => p.test(text));
}

interface ReloadEnv {
  now: () => number;
  storage: Pick<Storage, "getItem" | "setItem">;
  reload: () => void;
}

/** Eski sürüm hatasıysa ve son 30 saniyede yenilenmediyse sayfayı yeniler; yenilediyse true. */
export function reloadIfStale(error: unknown, env: ReloadEnv): boolean {
  if (!isStaleBundleError(error)) return false;
  let last = 0;
  try {
    last = Number(env.storage.getItem(RELOAD_KEY) ?? 0);
  } catch {
    // Depolama kapalıysa (gizli sekme vb.) yine de bir kez dene.
  }
  if (env.now() - last < RELOAD_GAP_MS) return false;
  try {
    env.storage.setItem(RELOAD_KEY, String(env.now()));
  } catch {
    // Yazılamazsa döngü riski: yenileme yapma.
    return false;
  }
  env.reload();
  return true;
}

/** Yalnızca web'de çağrılır (kök düzen). Global hata ve yakalanmamış söz reddi dinlenir. */
export function installStaleBundleReload(win: Window = window): void {
  const env: ReloadEnv = {
    now: () => Date.now(),
    storage: win.sessionStorage,
    reload: () => win.location.reload(),
  };
  win.addEventListener("error", (e) => {
    reloadIfStale((e as ErrorEvent).error ?? (e as ErrorEvent).message, env);
  });
  win.addEventListener("unhandledrejection", (e) => {
    reloadIfStale((e as PromiseRejectionEvent).reason, env);
  });
}
