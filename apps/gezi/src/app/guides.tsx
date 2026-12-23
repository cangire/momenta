import { router, Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Pressable } from "react-native";

import { guideSource, roundTry } from "@/components/guide-text";
import { Button, Card, Chips, Screen, T } from "@/components/ui";
import { CITIES, cityById } from "@/data/cities";
import { BANDS, browse, LENGTHS, perPersonTry, type Guide, type PriceRange } from "@/lib/guides";
import { useStore } from "@/lib/store";

const ALL = "hepsi";
const CITY_OPTIONS = [{ value: ALL, label: "Bütün şehirler" }, ...CITIES.map((c) => ({ value: c.id, label: c.name }))];
const byIndex = (list: { label: string }[]) => list.map((x, value) => ({ value, label: x.label }));
const PAGE = 15;

export default function GuidesScreen() {
  const params = useLocalSearchParams<{ city?: string }>();
  const { rates } = useStore();
  const [cityId, setCityId] = useState<string | null>(cityById(params.city ?? null)?.id ?? null);
  const [band, setBand] = useState(0);
  const [length, setLength] = useState(0);
  const [shown, setShown] = useState(PAGE);
  const { list, range } = browse({ cityId, band, length }, rates);
  const city = cityById(cityId);
  // Şehirle açıldıysa o şehir sıranın başında durur; yoksa seçili düğme ekranın dışında kalıyordu.
  const first = cityById(params.city ?? null)?.id;
  const cityOptions = first
    ? [...CITY_OPTIONS].sort((a, b) => Number(b.value === first) - Number(a.value === first))
    : CITY_OPTIONS;

  return (
    <Screen top={false}>
      <Stack.Screen options={{ title: "Rehberler" }} />
      <T kind="h1">{city ? `${city.name} rehberleri` : "Kim, nereyi, kaça gezdi?"}</T>
      <Chips
        nowrap
        options={cityOptions}
        selected={[cityId ?? ALL]}
        onPress={(v) => {
          setCityId(v === ALL ? null : v);
          setShown(PAGE);
        }}
      />
      <T kind="label">Kişi başı tutar</T>
      <Chips nowrap options={byIndex(BANDS)} selected={[band]} onPress={setBand} />
      <T kind="label">Süre</T>
      <Chips nowrap options={byIndex(LENGTHS)} selected={[length]} onPress={setLength} />

      {range ? <RangeCard range={range} /> : null}

      {list.length === 0 ? (
        <Card>
          <T kind="label">Bu seçimde rehber yok</T>
          <T kind="muted">Tutarı ya da süreyi genişletmeyi dene.</T>
          <Button
            ghost
            title="Tutar ve süreyi temizle"
            onPress={() => {
              setBand(0);
              setLength(0);
            }}
          />
        </Card>
      ) : null}
      {list.slice(0, shown).map((g) => (
        <GuideCard key={g.id} guide={g} price={perPersonTry(g, rates)} />
      ))}
      {list.length > shown ? <Button ghost title="Daha fazla göster" onPress={() => setShown(shown + PAGE)} /> : null}
      <T kind="small">Tutarlar kişi başı, ulaşım dahil ve bugünkü kurla. Eski gezinin fiyatı bugün farklı olabilir.</T>
    </Screen>
  );
}

function RangeCard({ range }: { range: PriceRange }) {
  return (
    <Card>
      <T kind="muted">
        {range.from === "travellers"
          ? `${range.count} ${range.sample ? "örnek " : ""}gezgin kişi başı bu aralıkta harcadı`
          : "Kişi başı tahminimiz"}
      </T>
      <T kind="h2">
        {roundTry(range.low)} - {roundTry(range.high)}
      </T>
      <T kind="muted">Ortadaki: {roundTry(range.middle)}</T>
    </Card>
  );
}

function GuideCard({ guide: g, price }: { guide: Guide; price: number }) {
  const names = g.days.flat().map((p) => p.name);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push({ pathname: "/guide/[id]", params: { id: g.id } })}
    >
      <Card>
        <T kind="small">{guideSource(g)}</T>
        <T kind="h2">{g.title}</T>
        <T kind="accent">
          Kişi başı {roundTry(price)}, {g.days.length} gün, {g.people} kişi
        </T>
        <T kind="muted">
          {names.slice(0, 4).join(", ")}
          {names.length > 4 ? ` ve ${names.length - 4} yer daha` : ""}
        </T>
      </Card>
    </Pressable>
  );
}
