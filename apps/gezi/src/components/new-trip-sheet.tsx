import { useState } from "react";

import { Button, Chips, Field, Sheet, Stepper, T } from "@/components/ui";
import { CURRENCIES, CURRENCY_SIGN } from "@/lib/money";
import { useStore } from "@/lib/store";
import { emptyTrip, MAX_DAYS } from "@/lib/trips";
import type { Currency } from "@/lib/types";

const OPTIONS = CURRENCIES.map((value) => ({ value, label: `${value} ${CURRENCY_SIGN[value]}` }));

export function NewTripSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { add } = useStore();
  const [name, setName] = useState("");
  const [days, setDays] = useState(3);
  const [currency, setCurrency] = useState<Currency>("TRY");
  return (
    <Sheet open={open} title="Boş rehber" onClose={onClose}>
      <Field label="Rehberin adı" value={name} onChangeText={setName} placeholder="Karadeniz turu" maxLength={60} />
      <Stepper label="Gün" value={days} min={1} max={MAX_DAYS} onChange={setDays} />
      <T kind="muted">Para birimi</T>
      <Chips options={OPTIONS} selected={[currency]} onPress={setCurrency} />
      <Button
        title="Rehberi aç"
        disabled={!name.trim()}
        onPress={() => {
          add(emptyTrip(name.trim(), days, currency));
          setName("");
          onClose();
        }}
      />
    </Sheet>
  );
}
