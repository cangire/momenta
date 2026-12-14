// Testler için sahte fetch: istekleri kaydeder, işleyicinin döndürdüğünü JSON yanıt olarak verir
// (Response dönerse olduğu gibi). Yalnızca testlerden içe aktarılır; fonksiyonlara paketlenmez.

export interface StubCall {
  url: URL;
  body: string;
}

export function stubFetch(handler: (url: URL, body: string) => unknown) {
  const calls: StubCall[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = ((input: Request | URL | string, init: RequestInit = {}) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const body = typeof init.body === "string" ? init.body : init.body ? String(init.body) : "";
    calls.push({ url, body });
    const out = handler(url, body);
    return Promise.resolve(out instanceof Response ? out : new Response(JSON.stringify(out ?? null)));
  }) as typeof fetch;
  return {
    calls,
    restore: () => {
      globalThis.fetch = original;
    },
  };
}
