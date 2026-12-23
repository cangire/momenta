import { router, Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Linking, View } from "react-native";

import { EstimateList } from "@/components/estimate-list";
import { Button, Card, Chips, CityArt, Screen, Stepper, T } from "@/components/ui";
import { cityById } from "@/data/cities";
import { VISA_CHECKED_AT, VISA_URL, visaFor } from "@/data/visa";
import { dayText } from "@/lib/date";
import { PLACE_LABEL, TIER_LABEL } from "@/lib/labels";
import { convert, money } from "@/lib/money";
import { estimate, sumCosts } from "@/lib/plan";
import { useStore } from "@/lib/store";
import { tripFromCity } from "@/lib/trips";
import type { Tier } from "@/lib/types";

const TIERS = TIER_LABEL.map((label, value) => ({ value, label }));

export default function CityScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const city = cityById(id);
  const { add, rates } = useStore();
  const [days, setDays] = useState(city?.days ?? 3);
  const [people, setPeople] = useState(2);
  const [tier, setTier] = useState<Tier>(1);

  if (!city) {
    return (
      <Screen top={false}>
        <T kind="h2">Bu şehir bulunamadı</T>
        <Button title="Keşfet’e dön" onPress={() => router.replace("/")} />
      </Screen>
    );
  }
  const costs = estimate(city, days, people, tier);
  const visa = visaFor(city);

  return (
    <Screen top={false}>
      <Stack.Screen options={{ title: city.name }} />
      <View style={{ borderRadius: 18, overflow: "hidden" }}>
        <CityArt id={city.id} height={190} />
      </View>
      <T kind="h1">{city.name}</T>
      <T kind="muted">{city.tagline}</T>
      <Button
        title="Kendi rehberim yap"
        onPress={() => {
          add(tripFromCity(city, days, people, tier));
          router.navigate("/trip");
        }}
      />

      <Button
        ghost
        title={`${city.name} rehberlerini fiyata göre gez`}
        onPress={() => router.push({ pathname: "/guides", params: { city: city.id } })}
      />

      {visa ? (
        <Card>
          <T kind="label">{visa.short}</T>
          <T kind="muted">{visa.detail}</T>
          <T kind="small">
            Dışişleri Bakanlığı’ndan {VISA_CHECKED_AT} tarihinde kontrol edildi. Gitmeden önce yeniden bak.
          </T>
          <Button ghost title="Resmi sayfayı aç" onPress={() => void Linking.openURL(VISA_URL)} />
        </Card>
      ) : null}

      <Card>
        <T kind="h2">Yaklaşık ne tutar?</T>
        <Stepper label="Gün" value={days} min={1} max={14} onChange={setDays} />
        <Stepper label="Kişi" value={people} min={1} max={8} onChange={setPeople} />
        <Chips options={TIERS} selected={[tier]} onPress={(v) => setTier(v as Tier)} />
        <EstimateList costs={costs} currency={city.currency} />
        {city.currency !== "TRY" ? (
          <T kind="accent">
            Yaklaşık {money(Math.round(convert(sumCosts(costs), city.currency, "TRY", rates) / 100) * 100, "TRY")}
          </T>
        ) : null}
        <T kind="small">Elle hazırlanmış tahmindir, güncel bilet ve otel fiyatı değildir.</T>
        {city.currency !== "TRY" ? <T kind="small">Kur: Avrupa Merkez Bankası, {dayText(rates.date)}.</T> : null}
      </Card>

      <T kind="h2">Duraklar</T>
      {city.places.map((p) => (
        <Card key={p.name}>
          <T kind="label">{p.name}</T>
          <T kind="muted">{p.note}</T>
          <T kind="small">{PLACE_LABEL[p.kind]}</T>
        </Card>
      ))}
    </Screen>
  );
}
