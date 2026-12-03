// Yük testi (yalnızca okuma): ana sayfa, arama, içerik sayfası ve veritabanından içerik listesi.
// Gerçek bir kullanıcının oturum anahtarıyla çalışır (sunucu fonksiyonları giriş istiyor) — test hesabı kullan.
//
// Kurulum: brew install k6
// Çalıştırma (önce düşük yük!):
//   SUPABASE_URL=https://<ref>.supabase.co \
//   SUPABASE_KEY=<publishable key> \
//   ACCESS_TOKEN=<test hesabının access token'ı> \
//   VUS=5 DURATION=1m k6 run scripts/load/k6-read.js
//
// Not: fonksiyonlarda kullanıcı başına hız sınırı var (ör. ana sayfa dakikada 30, içerik dakikada 120). Tek test
// hesabıyla yüksek VUS'ta 429 görmek beklenir; o zaman ya VUS'u düşür ya da birden çok test hesabı kullan.
// Dış API'ler (TMDB, IGDB…) önbelleğe alınmamış içeriklerde çağrılır; aramaları sınırlı tut.
import http from "k6/http";
import { check, sleep } from "k6";
import { Rate, Trend } from "k6/metrics";

const URL = __ENV.SUPABASE_URL;
const KEY = __ENV.SUPABASE_KEY;
const TOKEN = __ENV.ACCESS_TOKEN;
const VUS = Number(__ENV.VUS || 5);
const DURATION = __ENV.DURATION || "1m";

export const options = {
  scenarios: {
    read: {
      executor: "ramping-vus",
      startVUs: 1,
      stages: [
        { duration: "15s", target: VUS },
        { duration: DURATION, target: VUS },
        { duration: "10s", target: 0 },
      ],
    },
  },
  thresholds: {
    http_req_failed: ["rate<0.02"],
    "http_req_duration{kind:db}": ["p(95)<800"],
    "http_req_duration{kind:fn}": ["p(95)<2500"],
  },
};

const limited = new Rate("rate_limited");
const homeTime = new Trend("home_ms");

const headers = {
  apikey: KEY,
  Authorization: `Bearer ${TOKEN}`,
  "Content-Type": "application/json",
};

function fn(name, body) {
  const res = http.post(`${URL}/functions/v1/${name}`, JSON.stringify(body), { headers, tags: { kind: "fn", name } });
  limited.add(res.status === 429);
  return res;
}

const QUERIES = ["dune", "naruto", "witcher", "zelda", "harry potter"];

export function setup() {
  if (!URL || !KEY || !TOKEN) throw new Error("SUPABASE_URL, SUPABASE_KEY ve ACCESS_TOKEN gerekli");
  // İçerik sayfaları için gerçek kimlikler.
  const res = http.get(`${URL}/rest/v1/media_items?select=id&limit=50&order=updated_at.desc`, { headers });
  const ids = (res.json() || []).map((r) => r.id);
  return { ids };
}

export default function (data) {
  const home = fn("home", {});
  homeTime.add(home.timings.duration);
  check(home, { "home 200": (r) => r.status === 200 || r.status === 429 });
  sleep(1);

  if (data.ids.length) {
    const id = data.ids[Math.floor(Math.random() * data.ids.length)];
    const detail = fn("media-detail", { id });
    check(detail, { "detail 200": (r) => r.status === 200 || r.status === 429 });
    sleep(1);

    const lib = http.get(`${URL}/rest/v1/media_items?select=id,title,poster_url&id=eq.${id}`, {
      headers,
      tags: { kind: "db", name: "media_items" },
    });
    check(lib, { "db 200": (r) => r.status === 200 });
  }

  // Arama dış API'lere gidebilir: her döngüde değil, ara sıra.
  if (Math.random() < 0.2) {
    const q = QUERIES[Math.floor(Math.random() * QUERIES.length)];
    const search = fn("search", { query: q });
    check(search, { "search 200": (r) => r.status === 200 || r.status === 429 });
  }
  sleep(2);
}
