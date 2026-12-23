import { router } from "expo-router";
import { useState } from "react";

import { NewTripSheet } from "@/components/new-trip-sheet";
import { Button, Card, Screen, T } from "@/components/ui";

export function NoTrip() {
  const [open, setOpen] = useState(false);
  return (
    <Screen>
      <T kind="h1">Henüz rehberin yok</T>
      <Card>
        <T kind="muted">Hazır bir şehri kopyala, bütçene göre öneri al ya da boş başla. Hepsi telefonunda kalır.</T>
        <Button title="Şehirlere bak" onPress={() => router.navigate("/")} />
        <Button ghost title="Bana plan yap" onPress={() => router.navigate("/plan")} />
        <Button ghost title="Boş rehber aç" onPress={() => setOpen(true)} />
      </Card>
      <NewTripSheet open={open} onClose={() => setOpen(false)} />
    </Screen>
  );
}
