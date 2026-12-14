/// <reference types="jest" />
// Testler için sahte Supabase istemcisi: her `from(tablo)` / `rpc(ad)` çağrısının zincirini (eq, in, insert, update…)
// kaydeder ve sıradaki hazır yanıtı döner. Yanıt verilmemişse { data: null, error: null }.
//
//   const mockDb = createSupabaseMock();
//   jest.mock("@/lib/supabase", () => ({ get supabase() { return mockDb.supabase; } }));
//   mockDb.respond("from:user_library", { data: [...] });   // ya da "rpc:ad", "fn:edge-fonksiyonu"
//   expect(mockDb.call("from:user_library").args("eq")).toEqual([["user_id", "u1"], ["media_id", "m1"]]);

type Result = { data?: unknown; error?: { message: string; code?: string } | null; count?: number | null };

export interface RecordedCall {
  target: string;
  chain: [string, unknown[]][];
  /** Zincirde bu adımın argümanları (her çağrı için bir dizi). */
  args(step: string): unknown[][];
  /** Zincirde bu adımın ilk argümanı (insert / update / upsert gövdesi, rpc argümanları). */
  first(step: string): unknown;
}

export function createSupabaseMock() {
  const queue = new Map<string, Result[]>();
  const calls: RecordedCall[] = [];

  const next = (target: string): Result => queue.get(target)?.shift() ?? {};

  function builder(target: string, firstStep?: [string, unknown[]]) {
    const rec: RecordedCall = {
      target,
      chain: firstStep ? [firstStep] : [],
      args: (step) => rec.chain.filter(([s]) => s === step).map(([, a]) => a),
      first: (step) => rec.chain.find(([s]) => s === step)?.[1][0],
    };
    calls.push(rec);
    let result: Result | undefined;
    const proxy: unknown = new Proxy(
      {},
      {
        get(_, prop) {
          if (prop === "then") {
            result ??= next(target);
            const settled = { data: null, error: null, count: null, ...result };
            return (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) =>
              Promise.resolve(settled).then(resolve, reject);
          }
          return (...a: unknown[]) => {
            rec.chain.push([String(prop), a]);
            return proxy;
          };
        },
      },
    );
    return proxy;
  }

  const supabase = {
    from: (table: string) => builder(`from:${table}`),
    rpc: (name: string, args?: unknown) => builder(`rpc:${name}`, ["rpc", [args]]),
    functions: {
      invoke: (name: string, opts?: unknown) => builder(`fn:${name}`, ["invoke", [opts]]),
    },
    storage: {
      from: (bucket: string) => builder(`storage:${bucket}`),
    },
    channel: () => ({ on: () => ({ subscribe: () => ({}) }), subscribe: () => ({}) }),
    removeChannel: jest.fn(),
  };

  return {
    supabase,
    calls,
    /** Bu hedefin sonraki çağrılarına sırayla verilecek yanıtlar ("from:tablo" ya da "rpc:ad"). */
    respond(target: string, ...results: Result[]) {
      queue.set(target, [...(queue.get(target) ?? []), ...results]);
    },
    /** Hedefe yapılan n'inci çağrı (varsayılan ilki). */
    call(target: string, n = 0): RecordedCall {
      const found = calls.filter((c) => c.target === target)[n];
      if (!found)
        throw new Error(`${target} için ${n}. çağrı yok (yapılanlar: ${calls.map((c) => c.target).join(", ")})`);
      return found;
    },
    count: (target: string) => calls.filter((c) => c.target === target).length,
    reset() {
      queue.clear();
      calls.length = 0;
    },
  };
}
