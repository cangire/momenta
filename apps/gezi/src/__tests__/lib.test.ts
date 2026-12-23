import AsyncStorage from "@react-native-async-storage/async-storage";

import { CITIES, cityById } from "@/data/cities";
import { SCENES } from "@/data/scenes";
import { visaFor } from "@/data/visa";
import { BUNDLED_RATES, convert, money, num, parseAmount, parseEcb } from "@/lib/money";
import { estimate, inRegion, offers, planCosts, spentCosts, spread, sumCosts, type Wish } from "@/lib/plan";
import { loadTrips, saveTrips } from "@/lib/storage";
import {
  addDay,
  addStop,
  emptyTrip,
  moveStop,
  removeLastDay,
  toggleStop,
  tripFromCity,
  tripFromOffer,
} from "@/lib/trips";

const roma = cityById("roma")!;
const wish: Wish = { budget: 60000, days: 3, people: 2, region: "all", interests: ["sight", "food"], busy: false };

describe("şehir verisi", () => {
  it("20 şehir, hepsinin çizimi ve durakları var; tahminler artan sırada", () => {
    expect(CITIES).toHaveLength(20);
    expect(new Set(CITIES.map((c) => c.id)).size).toBe(20);
    for (const c of CITIES) {
      expect(SCENES[c.id]).toContain("<svg");
      expect(c.places.length).toBeGreaterThanOrEqual(6);
      for (const [a, b, d] of Object.values(c.estimate)) expect(a < b && b < d).toBe(true);
    }
  });
  it("vize: yurt içi yok, bilinmeyen ülke vizeli sayılır", () => {
    expect(visaFor(cityById("izmir")!)).toBeNull();
    expect(visaFor(cityById("batum")!)?.detail).toContain("sigorta");
    expect(visaFor({ ...roma, country: "Bilinmeyen" })?.free).toBe(false);
    expect(CITIES.filter((c) => inRegion(c, "visaFree"))).toHaveLength(13);
  });
});

describe("para", () => {
  it("biçim ve ayrıştırma", () => {
    expect(num(1234567.4)).toBe("1.234.567");
    expect(money(1250, "EUR")).toBe("€1.250");
    expect(money(1250, "TRY")).toBe("1.250 ₺");
    expect(money(1250.5, "TRY", true)).toBe("1.250,50 ₺");
    expect(money(1250, "TRY", true)).toBe("1.250 ₺");
    expect(parseAmount("1.250,50")).toBe(1250.5);
    expect(parseAmount("1250.5")).toBe(1250.5);
    expect(parseAmount("1.250")).toBe(1250);
    expect(parseAmount("1.250.000")).toBe(1250000);
    for (const bad of ["", "0", "abc", "-5", "1,2,3", "9999999999"]) expect(parseAmount(bad)).toBeNull();
  });
  it("kur çevirme ve ECB dosyası", () => {
    expect(convert(convert(100, "TRY", "USD", BUNDLED_RATES), "USD", "TRY", BUNDLED_RATES)).toBeCloseTo(100);
    const cubes = ["TRY", "USD", "GBP", "CZK", "HUF"].map((c, i) => `<Cube currency='${c}' rate='${i + 1}.5'/>`);
    expect(parseEcb(`<Cube time='2026-12-24'>${cubes.join("")}</Cube>`)).toMatchObject({
      date: "2026-12-24",
      perEuro: { EUR: 1, TRY: 1.5, HUF: 5.5 },
    });
    expect(parseEcb(`<Cube time='2026-12-24'>${cubes.slice(1).join("")}</Cube>`)).toBeNull();
    expect(parseEcb("<html>hata</html>")).toBeNull();
  });
});

describe("tahmin ve öneri", () => {
  it("Roma, 4 gün, 2 kişi, orta", () => {
    expect(estimate(roma, 4, 2, 1)).toEqual({ transport: 340, lodging: 390, food: 336, local: 72, entry: 136 });
    expect(estimate(roma, 1, 3, 1).lodging).toBe(0);
    expect(estimate(roma, 2, 3, 1).lodging).toBe(260);
  });
  it("sığan öneri bütçeyi aşmaz, bölgeye uyar", () => {
    for (const region of ["all", "domestic", "abroad", "visaFree"] as const) {
      const list = offers({ ...wish, region }, BUNDLED_RATES);
      expect(list.length).toBeGreaterThan(0);
      for (const o of list) {
        expect(inRegion(o.city, region)).toBe(true);
        if (o.fits) expect(o.cost).toBeLessThanOrEqual(wish.budget);
      }
      const firstUnfit = list.findIndex((o) => !o.fits);
      if (firstUnfit >= 0) expect(list.slice(firstUnfit).some((o) => o.fits)).toBe(false);
    }
  });
  it("düşük bütçede hiçbiri sığmaz, kısaltma önerisi en az 2 gün", () => {
    const list = offers({ ...wish, budget: 12000 }, BUNDLED_RATES);
    expect(list.some((o) => o.fits)).toBe(false);
    expect(list.find((o) => o.city.id === "istanbul")?.fitsInDays).toBe(2);
    for (const o of list) if (o.fitsInDays !== null) expect(o.fitsInDays).toBeGreaterThanOrEqual(2);
  });
  it("duraklar yalnızca şehrin listesinden, sevilen türler önce", () => {
    const o = offers({ ...wish, interests: ["food"] }, BUNDLED_RATES).find((x) => x.city.id === "roma")!;
    expect(o.stops).toHaveLength(6);
    expect(o.matching).toBe(3);
    for (const s of o.stops) expect(roma.places).toContain(s);
  });
  it("dağıtım: sırayı korur, hiçbir durak kaybolmaz", () => {
    expect(spread([1, 2, 3, 4, 5], 2)).toEqual([
      [1, 2, 3],
      [4, 5],
    ]);
    expect(spread([1], 3).flat()).toEqual([1]);
    expect(spread([], 2)).toEqual([[], []]);
  });
});

describe("rehber", () => {
  const trip = tripFromCity(roma, 3, 2, 1);
  it("öneriden rehber: gün ve durak sayısı", () => {
    const t = tripFromOffer({ city: roma, tier: 0 }, wish);
    expect(t.days.map((d) => d.length)).toEqual([2, 2, 2]);
    expect(t.tier).toBe(0);
  });
  it("taşıma günler arasında çalışır, uçlarda değişmez", () => {
    const first = trip.days[0][0];
    expect(moveStop(trip, first.id, -1)).toBe(trip);
    const lastOfDay1 = trip.days[0].at(-1)!;
    const moved = moveStop(trip, lastOfDay1.id, 1);
    expect(moved.days[1][0].id).toBe(lastOfDay1.id);
    expect(moveStop(moved, lastOfDay1.id, -1).days).toEqual(trip.days);
    expect(moveStop(trip, first.id, 1).days[0][1].id).toBe(first.id);
    const veryLast = trip.days[2].at(-1)!;
    expect(moveStop(trip, veryLast.id, 1)).toBe(trip);
  });
  it("durak ekleme, işaretleme, gün silme", () => {
    let t = addDay(emptyTrip("Karadeniz", 1, "TRY"));
    t = addStop(t, 1, { name: "Ayder", kind: "outdoor", note: "" });
    expect(removeLastDay(t)).toBe(t);
    expect(removeLastDay(addDay(t)).days).toHaveLength(2);
    expect(toggleStop(t, t.days[1][0].id).days[1][0].done).toBe(true);
  });
  it("plan tutarında seçilenler tahminin yerine geçer; şehirsiz rehberde tahmin yok", () => {
    const before = sumCosts(planCosts(trip)!);
    const after = sumCosts(planCosts({ ...trip, picks: { transport: { title: "x", amount: 100 } } })!);
    expect(after).toBe(before - 340 + 100);
    expect(planCosts(emptyTrip("a", 2, "TRY"))).toBeNull();
  });
  it("masraf toplamı girildiği günkü kurla", () => {
    const e = { id: "1", kind: "food" as const, title: "", date: "2026-12-23" };
    const t = {
      ...trip,
      expenses: [
        { ...e, amount: 10, currency: "EUR" as const, rate: 1 },
        { ...e, id: "2", amount: 550, currency: "TRY" as const, rate: 0.02 },
      ],
    };
    expect(spentCosts(t).food).toBeCloseTo(21);
  });
});

describe("kayıt", () => {
  beforeEach(() => AsyncStorage.clear());
  it("yazıp okur", async () => {
    const saved = { trips: [tripFromCity(roma, 2, 1, 1)], currentId: "x" };
    await saveTrips(saved);
    expect(await loadTrips()).toEqual({ saved, broken: false });
  });
  it("bozuk kaydı yedekler", async () => {
    await AsyncStorage.setItem("gezi:v1", '{"trips":[{"id":1}]}');
    expect((await loadTrips()).broken).toBe(true);
    expect(await AsyncStorage.getItem("gezi:bozuk")).toContain('"id":1');
  });
});
