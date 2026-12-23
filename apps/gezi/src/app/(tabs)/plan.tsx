import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";

import { Button, Card, Chips, CityArt, Field, Screen, Stepper, T } from "@/components/ui";
import { visaFor } from "@/data/visa";
import { INTEREST_LABEL, TIER_LABEL } from "@/lib/labels";
import { money, num, parseAmount } from "@/lib/money";
import { offers, REGION_LABEL, type Offer, type Region, type Wish } from "@/lib/plan";
import { useStore } from "@/lib/store";
import { tripFromOffer } from "@/lib/trips";
import type { PlaceKind } from "@/lib/types";

const REGIONS = (Object.keys(REGION_LABEL) as Region[]).map((value) => ({ value, label: REGION_LABEL[value] }));
const INTERESTS = (Object.keys(INTEREST_LABEL) as PlaceKind[]).map((value) => ({
  value,
  label: INTEREST_LABEL[value],
}));
const PACES = [
  { value: "calm", label: "Sakin, günde 2 yer" },
  { value: "busy", label: "Dolu, günde 3 yer" },
];
const SHOWN = 5;

export default function PlanScreen() {
  const { add, rates } = useStore();
  const [budget, setBudget] = useState("60.000");
  const [wish, setWish] = useState<Omit<Wish, "budget">>({
    days: 3,
    people: 2,
    region: "all",
    interests: ["sight", "food"],
    busy: false,
  });
  const [result, setResult] = useState<{ wish: Wish; list: Offer[] } | null>(null);
  const amount = parseAmount(budget);
  // Seçim değişince eski sonuç kalkar: listedeki tutar her zaman ekrandaki seçime ait olur.
  const set = (p: Partial<Omit<Wish, "budget">>) => {
    setWish((w) => ({ ...w, ...p }));
    setResult(null);
  };

  return (
    <Screen>
      <T kind="h1">Bana plan yap</T>
      <Field
        label="Toplam bütçe (₺, herkes için)"
        value={budget}
        inputMode="decimal"
        onChangeText={(v) => {
          setBudget(v);
          setResult(null);
        }}
        onBlur={() => amount && setBudget(num(amount))}
      />
      {amount === null ? <T kind="accent">Bütçeyi rakamla yaz, örneğin 60.000.</T> : null}
      <Stepper label="Gün" value={wish.days} min={1} max={14} onChange={(days) => set({ days })} />
      <Stepper label="Kişi" value={wish.people} min={1} max={8} onChange={(people) => set({ people })} />
      <T kind="label">Nereye?</T>
      <Chips options={REGIONS} selected={[wish.region]} onPress={(region) => set({ region })} />
      <T kind="label">Neyi seversin?</T>
      <Chips
        multiple
        options={INTERESTS}
        selected={wish.interests}
        onPress={(k) =>
          set({
            interests: wish.interests.includes(k) ? wish.interests.filter((x) => x !== k) : [...wish.interests, k],
          })
        }
      />
      <T kind="label">Tempo</T>
      <Chips options={PACES} selected={[wish.busy ? "busy" : "calm"]} onPress={(v) => set({ busy: v === "busy" })} />
      <Button
        title="Plan öner"
        disabled={amount === null}
        onPress={() => {
          if (amount === null) return;
          const w = { ...wish, budget: amount };
          setResult({ wish: w, list: offers(w, rates) });
        }}
      />

      {result ? (
        <>
          <T kind="h2">{result.list[0]?.fits ? "Bütçene uyanlar" : "Bu bütçeye sığan şehir çıkmadı"}</T>
          {!result.list[0]?.fits ? <T kind="muted">En yakın seçenekler ekonomik tahminle:</T> : null}
          {result.list
            .filter((o) => o.fits || !result.list[0].fits)
            .slice(0, SHOWN)
            .map((o) => (
              <Card key={o.city.id} style={{ padding: 0, gap: 0 }}>
                <CityArt id={o.city.id} height={100} />
                <View style={{ padding: 14, gap: 6 }}>
                  <T kind="h2">{o.city.name}</T>
                  <T kind={o.fits ? "ok" : "accent"}>
                    Yaklaşık {money(o.cost, "TRY")}
                    {o.fits
                      ? `, ${TIER_LABEL[o.tier].toLocaleLowerCase("tr")} gezi`
                      : `, bütçeni ${money(o.cost - result.wish.budget, "TRY")} aşıyor`}
                  </T>
                  {o.fitsInDays ? <T kind="muted">{o.fitsInDays} güne indirirsen sığar.</T> : null}
                  <T kind="small">{[o.city.country, visaFor(o.city)?.short].filter(Boolean).join(", ")}</T>
                  <T kind="muted">{o.stops.map((s) => s.name).join(", ")}</T>
                  <Button
                    title="Bu planı rehberime al"
                    onPress={() => {
                      add(tripFromOffer(o, result.wish));
                      router.navigate("/trip");
                    }}
                  />
                </View>
              </Card>
            ))}
          <T kind="small">Tutarlar elle hazırlanmış tahmindir. Almadan önce güncel bilet ve otel fiyatına bak.</T>
        </>
      ) : null}
    </Screen>
  );
}
