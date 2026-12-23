import { router, Stack, useLocalSearchParams } from "expo-router";
import { View } from "react-native";

import { EstimateList } from "@/components/estimate-list";
import { guideSource, roundTry } from "@/components/guide-text";
import { Button, Card, CityArt, Screen, T } from "@/components/ui";
import { allGuides, perPersonTry } from "@/lib/guides";
import { PLACE_LABEL } from "@/lib/labels";
import type { Costs } from "@/lib/plan";
import { useStore } from "@/lib/store";
import { tripFromGuide } from "@/lib/trips";
import type { CostKind } from "@/lib/types";

export default function GuideScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { add, rates } = useStore();
  const g = allGuides().find((x) => x.id === id);
  if (!g) {
    return (
      <Screen top={false}>
        <T kind="h2">Bu rehber artık yok</T>
        <Button title="Rehberlere dön" onPress={() => router.replace("/guides")} />
      </Screen>
    );
  }
  const each = Object.fromEntries(Object.entries(g.costs).map(([k, v]) => [k as CostKind, v / g.people])) as Costs;

  return (
    <Screen top={false}>
      <Stack.Screen options={{ title: g.city.name }} />
      <View style={{ borderRadius: 18, overflow: "hidden" }}>
        <CityArt id={g.city.id} height={150} />
      </View>
      <T kind="small">{guideSource(g)}</T>
      <T kind="h1">{g.title}</T>
      <T kind="accent">
        Kişi başı {roundTry(perPersonTry(g, rates))}, {g.days.length} gün, {g.people} kişi
      </T>
      <Button
        title="Kendi rehberim yap"
        onPress={() => {
          add(tripFromGuide(g));
          router.navigate("/trip");
        }}
      />
      <Card>
        <T kind="h2">{g.by === null ? "Kişi başı tahmin" : "Kişi başı neye harcadı?"}</T>
        <EstimateList costs={each} currency={g.city.currency} />
      </Card>
      {g.days.map((day, i) => (
        <Card key={i}>
          <T kind="h2">{i + 1}. gün</T>
          {day.map((p) => (
            <View key={p.name}>
              <T kind="label">{p.name}</T>
              <T kind="small">{PLACE_LABEL[p.kind]}</T>
              <T kind="muted">{p.note}</T>
            </View>
          ))}
        </Card>
      ))}
    </Screen>
  );
}
