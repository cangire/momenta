import { router } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";

import { Button, Card, Chips, CityArt, Field, Screen, T } from "@/components/ui";
import { CITIES } from "@/data/cities";
import { visaFor } from "@/data/visa";
import { convert, money } from "@/lib/money";
import { estimate, inRegion, REGION_LABEL, sumCosts, type Region } from "@/lib/plan";
import { cityMatches } from "@/lib/search";
import { useStore } from "@/lib/store";

const REGIONS = (Object.keys(REGION_LABEL) as Region[]).map((value) => ({
  value,
  label: value === "all" ? "Hepsi" : REGION_LABEL[value],
}));

export default function Explore() {
  const { rates } = useStore();
  const [query, setQuery] = useState("");
  const [region, setRegion] = useState<Region>("all");
  const list = CITIES.filter((c) => inRegion(c, region) && cityMatches(c, query));

  return (
    <Screen>
      <T kind="h1">Nereye gidiyoruz?</T>
      <Button title="Bütçeme göre öner" onPress={() => router.navigate("/plan")} />
      <Button ghost title="Rehberleri gez: kim, kaça?" onPress={() => router.push("/guides")} />
      <Field
        label="Şehir, ülke ya da yer ara"
        value={query}
        onChangeText={setQuery}
        autoCorrect={false}
        placeholder="Roma, Ayasofya…"
      />
      <Chips options={REGIONS} selected={[region]} onPress={setRegion} />
      {list.length === 0 ? (
        <Card>
          <T kind="label">Bu aramada hazır rehber yok</T>
          <T kind="muted">Rehberim sekmesinden kendi rehberini boş başlatabilirsin.</T>
        </Card>
      ) : null}
      {list.map((c) => {
        const perPerson = convert(sumCosts(estimate(c, c.days, 2, 1)) / 2, c.currency, "TRY", rates);
        return (
          <Pressable
            key={c.id}
            accessibilityRole="button"
            onPress={() => router.push({ pathname: "/city/[id]", params: { id: c.id } })}
          >
            <Card style={{ padding: 0, gap: 0 }}>
              <CityArt id={c.id} height={140} />
              <View style={{ padding: 14, gap: 4 }}>
                <T kind="h2">{c.name}</T>
                <T kind="muted">{c.tagline}</T>
                <T kind="small">{[c.country, visaFor(c)?.short, `${c.days} gün`].filter(Boolean).join(", ")}</T>
                <T kind="accent">Kişi başı yaklaşık {money(Math.round(perPerson / 100) * 100, "TRY")}</T>
              </View>
            </Card>
          </Pressable>
        );
      })}
      <T kind="small">
        Tutarlar iki kişi, orta seviye gezi için elle hazırlanmış tahmindir; bilet ya da otel fiyatı değildir.
      </T>
    </Screen>
  );
}
