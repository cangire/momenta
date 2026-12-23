// ÖRNEK gezginler: gerçek kişi ya da gerçek harcama değildir. Yalnızca geliştirme sürümünde görünür (lib/guides.ts);
// mağaza sürümünde paylaşılan gerçek rehberler sunucudan gelene kadar yalnızca hazır rehberler listelenir.
import type { CostKind } from "@/lib/types";

export interface GuideRow {
  city: string;
  by: string;
  title: string;
  people: number;
  /** Gezinin ayı, YYYY-AA */
  month: string;
  /** Günlere göre, şehrin durak listesindeki sıra */
  days: number[][];
  /** Bütün grubun harcaması, şehrin para biriminde */
  spent: Partial<Record<CostKind, number>>;
}

export const SAMPLE_GUIDES: GuideRow[] = [
  {
    city: "roma",
    by: "elifyolda",
    title: "Az müze, çok yürüyüş",
    people: 2,
    month: "2026-10",
    days: [
      [0, 1, 2],
      [3, 4, 5],
      [8, 7],
    ],
    spent: { transport: 260, lodging: 210, food: 230, local: 30, entry: 70 },
  },
  {
    city: "kapadokya",
    by: "mertgeziyor",
    title: "Balona binmeden Kapadokya",
    people: 2,
    month: "2026-05",
    days: [
      [0, 1, 2],
      [3, 4],
      [5, 6],
    ],
    spent: { transport: 6200, lodging: 7000, food: 6800, local: 2400, entry: 3600 },
  },
  {
    city: "gaziantep",
    by: "zeynepsofrada",
    title: "İki günde Antep sofrası",
    people: 2,
    month: "2026-09",
    days: [
      [1, 0, 2, 3],
      [4, 5, 6],
    ],
    spent: { transport: 4800, lodging: 2600, food: 5200, local: 700, entry: 600 },
  },
  {
    city: "belgrad",
    by: "kaanrota",
    title: "Nehir kenarında hafta sonu",
    people: 2,
    month: "2026-11",
    days: [[0, 3, 2], [1, 4, 6], [5]],
    spent: { transport: 220, lodging: 150, food: 190, local: 15, entry: 24 },
  },
  {
    city: "saraybosna",
    by: "tekbasinaece",
    title: "Tek başına Saraybosna",
    people: 1,
    month: "2026-04",
    days: [[0, 1, 2], [3, 4, 6], [5]],
    spent: { transport: 140, lodging: 120, food: 80, local: 14, entry: 18 },
  },
  {
    city: "prag",
    by: "denizerkenci",
    title: "Erken kalkanlara Prag",
    people: 2,
    month: "2026-06",
    days: [
      [0, 1, 3],
      [2, 5],
      [4, 6],
    ],
    spent: { transport: 300, lodging: 190, food: 210, local: 30, entry: 70 },
  },
  {
    city: "antalya",
    by: "sudedeniz",
    title: "Deniz sabah, antik kent öğleden sonra",
    people: 2,
    month: "2026-09",
    days: [[0, 4], [1, 5], [2, 6], [3]],
    spent: { transport: 5200, lodging: 9000, food: 8400, local: 2600, entry: 2200 },
  },
  {
    city: "izmir",
    by: "egelibaris",
    title: "Kordon ve Efes",
    people: 2,
    month: "2026-11",
    days: [[0, 1, 3], [5], [2, 6, 4]],
    spent: { transport: 4400, lodging: 6400, food: 6600, local: 1200, entry: 2400 },
  },
  {
    city: "istanbul",
    by: "vapurcu",
    title: "Vapurla İstanbul",
    people: 2,
    month: "2026-04",
    days: [
      [0, 1, 2],
      [3, 4],
      [5, 6],
    ],
    spent: { transport: 5200, lodging: 8200, food: 8000, local: 900, entry: 4300 },
  },
  {
    city: "tiflis",
    by: "hinkalisever",
    title: "Hamam, hinkali, manzara",
    people: 2,
    month: "2026-06",
    days: [
      [0, 1, 2],
      [3, 6],
      [4, 5],
    ],
    spent: { transport: 250, lodging: 130, food: 140, local: 35, entry: 42 },
  },
  {
    city: "budapeste",
    by: "tunaboyu",
    title: "Kaplıcalı Budapeşte",
    people: 2,
    month: "2026-10",
    days: [
      [0, 2, 3],
      [1, 5],
      [4, 6],
    ],
    spent: { transport: 280, lodging: 170, food: 190, local: 36, entry: 104 },
  },
  {
    city: "atina",
    by: "cananatinada",
    title: "Tepelerden Atina",
    people: 2,
    month: "2026-05",
    days: [
      [0, 1, 2],
      [3, 4],
      [6, 5],
    ],
    spent: { transport: 270, lodging: 190, food: 220, local: 40, entry: 84 },
  },
  {
    city: "trabzon",
    by: "yaylaci61",
    title: "Üç arkadaş yaylada",
    people: 3,
    month: "2026-09",
    days: [[3, 4, 5], [0, 6], [2], [1]],
    spent: { transport: 9600, lodging: 15000, food: 13000, local: 4800, entry: 1500 },
  },
  {
    city: "paris",
    by: "hostelci",
    title: "Ranzada uyuyup Paris’i gezmek",
    people: 1,
    month: "2026-11",
    days: [
      [0, 3],
      [4, 2],
      [5, 7],
    ],
    spent: { transport: 115, lodging: 95, food: 75, local: 24, entry: 30 },
  },
  {
    city: "paris",
    by: "sabahtreni",
    title: "Fırın fırın Paris",
    people: 2,
    month: "2026-04",
    days: [[2, 3, 5], [0, 4], [1], [7, 6]],
    spent: { transport: 300, lodging: 360, food: 310, local: 80, entry: 110 },
  },
  {
    city: "paris",
    by: "cizimdefteri",
    title: "Müze pasosuyla dört gün",
    people: 2,
    month: "2026-06",
    days: [
      [1, 2],
      [6, 5],
      [3, 0],
      [4, 7],
    ],
    spent: { transport: 410, lodging: 540, food: 420, local: 100, entry: 230 },
  },
  {
    city: "paris",
    by: "ikimizyolda",
    title: "Yıl dönümü için Montmartre",
    people: 2,
    month: "2026-10",
    days: [[4, 2], [0, 7], [5, 3], [6], [1]],
    spent: { transport: 480, lodging: 980, food: 760, local: 150, entry: 220 },
  },
  {
    city: "paris",
    by: "rahatgezgin",
    title: "Eyfel manzaralı otel",
    people: 2,
    month: "2026-05",
    days: [[0, 2], [1, 7], [6, 5], [4]],
    spent: { transport: 700, lodging: 1500, food: 980, local: 240, entry: 260 },
  },
];
