import { useState } from "react";
import { Pressable, View } from "react-native";

import { NewTripSheet } from "@/components/new-trip-sheet";
import { NoTrip } from "@/components/no-trip";
import { Button, Card, Chips, CityArt, Field, Mini, Row, Screen, Sheet, T } from "@/components/ui";
import { cityById } from "@/data/cities";
import { confirmDelete } from "@/lib/dialog";
import { PLACE_LABEL } from "@/lib/labels";
import { useStore } from "@/lib/store";
import { addDay, addStop, MAX_DAYS, moveStop, removeLastDay, removeStop, toggleStop } from "@/lib/trips";
import type { PlaceKind, Stop } from "@/lib/types";

const KINDS = (Object.keys(PLACE_LABEL) as PlaceKind[]).map((value) => ({ value, label: PLACE_LABEL[value] }));

export default function TripScreen() {
  const { current: trip, trips, update, select, remove } = useStore();
  const [creating, setCreating] = useState(false);
  const [addingTo, setAddingTo] = useState<number | null>(null);
  const [openStop, setOpenStop] = useState<string | null>(null);
  if (!trip) return <NoTrip />;

  const stops = trip.days.flat();
  const done = stops.filter((s) => s.done).length;
  const last = trip.days.length - 1;

  return (
    <Screen>
      {trips.length > 1 ? (
        <Chips options={trips.map((t) => ({ value: t.id, label: t.name }))} selected={[trip.id]} onPress={select} />
      ) : null}
      <View style={{ borderRadius: 18, overflow: "hidden" }}>
        <CityArt id={trip.cityId} height={150} />
      </View>
      <T kind="h1">{trip.name}</T>
      <T kind="muted">
        {trip.days.length} gün, {trip.people} kişi.{" "}
        {stops.length ? `${done} / ${stops.length} durak tamam.` : "Durak yok."}
      </T>

      {trip.days.map((day, i) => (
        <View key={i} style={{ gap: 8 }}>
          <T kind="h2">{i + 1}. gün</T>
          {day.map((s) => (
            <StopCard
              key={s.id}
              stop={s}
              open={openStop === s.id}
              onOpen={() => setOpenStop(openStop === s.id ? null : s.id)}
              onToggle={() => update((t) => toggleStop(t, s.id))}
              onMove={(dir) => update((t) => moveStop(t, s.id, dir))}
              onRemove={() =>
                confirmDelete("Durağı sil", `${s.name} rehberden silinsin mi?`, () =>
                  update((t) => removeStop(t, s.id)),
                )
              }
            />
          ))}
          <Button ghost title="Durak ekle" onPress={() => setAddingTo(i)} />
        </View>
      ))}

      <Row>
        <View style={{ flex: 1 }}>
          <Button ghost title="Gün ekle" disabled={trip.days.length >= MAX_DAYS} onPress={() => update(addDay)} />
        </View>
        {last > 0 && trip.days[last].length === 0 ? (
          <View style={{ flex: 1 }}>
            <Button ghost title="Son günü sil" onPress={() => update(removeLastDay)} />
          </View>
        ) : null}
      </Row>
      <Button ghost title="Yeni boş rehber" onPress={() => setCreating(true)} />
      <Button
        ghost
        title="Bu rehberi sil"
        onPress={() =>
          confirmDelete("Rehberi sil", `${trip.name}, durakları ve masraflarıyla silinsin mi? Geri alınamaz.`, () =>
            remove(trip.id),
          )
        }
      />
      <NewTripSheet open={creating} onClose={() => setCreating(false)} />
      <AddStopSheet key={`${trip.id}-${addingTo}`} day={addingTo} onClose={() => setAddingTo(null)} />
    </Screen>
  );
}

function StopCard(props: {
  stop: Stop;
  open: boolean;
  onOpen: () => void;
  onToggle: () => void;
  onMove: (dir: -1 | 1) => void;
  onRemove: () => void;
}) {
  const { stop } = props;
  return (
    <Card>
      <Row>
        <Mini
          text={stop.done ? "✓" : " "}
          label={`${stop.name}: ${stop.done ? "gidildi, geri al" : "gidildi işaretle"}`}
          onPress={props.onToggle}
        />
        <Pressable
          style={{ flex: 1 }}
          onPress={props.onOpen}
          accessibilityRole="button"
          accessibilityState={{ expanded: props.open }}
          aria-expanded={props.open}
        >
          <T kind="label" style={stop.done ? { textDecorationLine: "line-through" } : undefined}>
            {stop.name}
          </T>
          <T kind="small">{PLACE_LABEL[stop.kind]}</T>
        </Pressable>
      </Row>
      {props.open ? (
        <>
          {stop.note ? <T kind="muted">{stop.note}</T> : null}
          <Row>
            <Mini text="↑" label={`${stop.name} yukarı taşı`} onPress={() => props.onMove(-1)} />
            <Mini text="↓" label={`${stop.name} aşağı taşı`} onPress={() => props.onMove(1)} />
            <View style={{ flex: 1 }}>
              <Button ghost title="Sil" onPress={props.onRemove} />
            </View>
          </Row>
        </>
      ) : null}
    </Card>
  );
}

function AddStopSheet({ day, onClose }: { day: number | null; onClose: () => void }) {
  const { current: trip, update } = useStore();
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [kind, setKind] = useState<PlaceKind>("sight");
  if (!trip || day === null) return null;
  const used = new Set(trip.days.flat().map((s) => s.name));
  const ready = (cityById(trip.cityId)?.places ?? []).filter((p) => !used.has(p.name));
  return (
    <Sheet open title={`${day + 1}. güne durak ekle`} onClose={onClose}>
      {ready.length ? <T kind="label">Hazır listeden</T> : null}
      {ready.map((p) => (
        <Button
          key={p.name}
          ghost
          title={p.name}
          onPress={() => {
            update((t) => addStop(t, day, p));
            onClose();
          }}
        />
      ))}
      <Field label="Kendi durağın" value={name} onChangeText={setName} placeholder="Yerin adı" maxLength={80} />
      <Field label="Not (isteğe bağlı)" value={note} onChangeText={setNote} maxLength={300} multiline />
      <Chips options={KINDS} selected={[kind]} onPress={setKind} />
      <Button
        title="Ekle"
        disabled={!name.trim()}
        onPress={() => {
          update((t) => addStop(t, day, { name: name.trim(), kind, note: note.trim() }));
          onClose();
        }}
      />
    </Sheet>
  );
}
