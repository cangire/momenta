import { installStaleBundleReload, isStaleBundleError, RELOAD_KEY, reloadIfStale } from "@/lib/stale-bundle";

function memoryStorage(initial: Record<string, string> = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: (k: string) => data[k] ?? null,
    setItem: (k: string, v: string) => {
      data[k] = v;
    },
  };
}

describe("isStaleBundleError", () => {
  it("eski sürüm hatalarını tanır (Sentry'deki gerçek mesajlar)", () => {
    expect(isStaleBundleError(new SyntaxError("Unexpected token '<'"))).toBe(true);
    expect(isStaleBundleError(new Error('Requiring unknown module "829".'))).toBe(true);
    expect(isStaleBundleError("SyntaxError: Unexpected token '<'")).toBe(true);
    expect(isStaleBundleError({ name: "ChunkLoadError", message: "x" })).toBe(true);
    expect(isStaleBundleError(new TypeError("Failed to fetch dynamically imported module: /a.js"))).toBe(true);
  });

  it("diğer hataları yok sayar", () => {
    expect(isStaleBundleError(new Error("Network request failed"))).toBe(false);
    expect(isStaleBundleError(new SyntaxError("Unexpected token 'x'"))).toBe(false);
    expect(isStaleBundleError(undefined)).toBe(false);
    expect(isStaleBundleError(null)).toBe(false);
  });
});

describe("reloadIfStale", () => {
  it("eski sürüm hatasında bir kez yeniler, 30 saniye içinde tekrar yenilemez", () => {
    const storage = memoryStorage();
    const reload = jest.fn();
    let now = 1_000_000;
    const env = { now: () => now, storage, reload };
    expect(reloadIfStale(new SyntaxError("Unexpected token '<'"), env)).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(storage.data[RELOAD_KEY]).toBe("1000000");

    now += 5_000;
    expect(reloadIfStale(new SyntaxError("Unexpected token '<'"), env)).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);

    now += 30_000;
    expect(reloadIfStale(new Error('Requiring unknown module "1".'), env)).toBe(true);
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it("başka hatada yenilemez", () => {
    const reload = jest.fn();
    expect(reloadIfStale(new Error("boom"), { now: () => 0, storage: memoryStorage(), reload })).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });

  it("depolamaya yazılamazsa döngü riski yüzünden yenilemez", () => {
    const reload = jest.fn();
    const storage = {
      getItem: () => null,
      setItem: () => {
        throw new Error("QuotaExceeded");
      },
    };
    expect(reloadIfStale(new SyntaxError("Unexpected token '<'"), { now: () => 1e6, storage, reload })).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });
});

describe("installStaleBundleReload", () => {
  it("global hata ve söz reddi olaylarını dinler", () => {
    const handlers: Record<string, (e: unknown) => void> = {};
    const reload = jest.fn();
    const win = {
      sessionStorage: memoryStorage(),
      location: { reload },
      addEventListener: (type: string, h: (e: unknown) => void) => {
        handlers[type] = h;
      },
    } as unknown as Window;
    installStaleBundleReload(win);
    handlers.error({ error: new Error("unrelated"), message: "unrelated" });
    expect(reload).not.toHaveBeenCalled();
    handlers.unhandledrejection({ reason: new Error('Requiring unknown module "829".') });
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
