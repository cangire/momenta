import { useState } from "react";

import { EstimateList } from "@/components/estimate-list";
import { NoTrip } from "@/components/no-trip";
import { Button, Card, Chips, Field, Mini, Row, Screen, Sheet, T } from "@/components/ui";
import { dayText, localDay } from "@/lib/date";
import { confirmDelete } from "@/lib/dialog";
import { COST_KINDS, COST_LABEL } from "@/lib/labels";
import { convert, CURRENCIES, CURRENCY_SIGN, money, parseAmount } from "@/lib/money";
import { planCosts, spentCosts, sumCosts } from "@/lib/plan";
import { useStore } from "@/lib/store";
import { newId } from "@/lib/trips";
import type { CostKind, Currency, PickKind } from "@/lib/types";

const KINDS = COST_KINDS.map((value) => ({ value, label: COST_LABEL[value] }));
const MONEY = CURRENCIES.map((value) => ({ value, label: `${value} ${CURRENCY_SIGN[value]}` }));
type Form = { type: "expense" } | { type: "pick"; kind: PickKind };

export default function CostsScreen() {
  const { current: trip, rates, update } = useStore();
  const [form, setForm] = useState<Form | null>(null);
  if (!trip) return <NoTrip />;

  const plan = planCosts(trip);
  const spent = sumCosts(spentCosts(trip));
  const left = plan ? sumCosts(plan) - spent : null;
  const cur = trip.currency;

  return (
    <Screen>
      <T kind="h1">Neye patladı?</T>
      <T kind="muted">{trip.name}</T>
      <Card>
        <T kind="muted">Harcanan</T>
        <T kind="h1">{money(spent, cur)}</T>
        {cur !== "TRY" ? (
          <T kind="muted">Bugünkü kurla yaklaşık {money(convert(spent, cur, "TRY", rates), "TRY")}</T>
        ) : null}
        {trip.people > 1 && spent > 0 ? <T kind="muted">Kişi başı {money(spent / trip.people, cur)}</T> : null}
        {left !== null ? (
          <T kind={left >= 0 ? "ok" : "accent"}>
            {left >= 0 ? `Plana göre ${money(left, cur)} kaldı` : `Planı ${money(-left, cur)} aştın`}
          </T>
        ) : null}
      </Card>
      <Button title="Masraf ekle" onPress={() => setForm({ type: "expense" })} />

      {trip.expenses.map((e) => (
        <Card key={e.id}>
          <Row>
            <T kind="label" style={{ flex: 1 }}>
              {e.title || COST_LABEL[e.kind]}
            </T>
            <T kind="label">{money(e.amount * e.rate, cur)}</T>
            <Mini
              text="×"
              label={`${e.title || COST_LABEL[e.kind]} masrafını sil`}
              onPress={() =>
                confirmDelete("Masrafı sil", `${e.title || COST_LABEL[e.kind]} silinsin mi?`, () =>
                  update((t) => ({ ...t, expenses: t.expenses.filter((x) => x.id !== e.id) })),
                )
              }
            />
          </Row>
          <T kind="small">
            {[
              e.title ? COST_LABEL[e.kind] : null,
              dayText(e.date),
              e.currency !== cur ? `${money(e.amount, e.currency, true)} ödendi` : null,
            ]
              .filter(Boolean)
              .join(", ")}
          </T>
        </Card>
      ))}

      <T kind="h2">Ulaşım ve konaklama</T>
      <T kind="muted">Bulduğun bilet ve otelin tutarını yaz, plan tahmin yerine onu kullansın.</T>
      {(["transport", "lodging"] as const).map((k) => {
        const p = trip.picks[k];
        return (
          <Card key={k}>
            <T kind="label">{COST_LABEL[k]}</T>
            <T kind="muted">{p ? `${p.title || "Seçimin"}: ${money(p.amount, cur)}` : "Henüz seçmedin"}</T>
            <Button ghost title={p ? "Değiştir" : "Tutar yaz"} onPress={() => setForm({ type: "pick", kind: k })} />
            {p ? (
              <Button
                ghost
                title="Seçimi kaldır"
                onPress={() => update((t) => ({ ...t, picks: { ...t.picks, [k]: undefined } }))}
              />
            ) : null}
          </Card>
        );
      })}

      {plan ? (
        <Card>
          <T kind="h2">Plan tutarı</T>
          <EstimateList costs={plan} currency={cur} />
          <T kind="small">Seçmediklerin elle hazırlanmış tahmindir.</T>
        </Card>
      ) : null}
      <T kind="small">Kur: Avrupa Merkez Bankası, {dayText(rates.date)}. Bankanın uyguladığı kur farklı olabilir.</T>
      {form ? <MoneySheet form={form} onClose={() => setForm(null)} /> : null}
    </Screen>
  );
}

function MoneySheet({ form, onClose }: { form: Form; onClose: () => void }) {
  const { current: trip, rates, update } = useStore();
  const [amount, setAmount] = useState("");
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<CostKind>("food");
  const [currency, setCurrency] = useState<Currency>(trip?.currency ?? "TRY");
  if (!trip) return null;
  const value = parseAmount(amount);
  const rate = convert(1, currency, trip.currency, rates);
  const expense = form.type === "expense";

  function save() {
    if (value === null) return;
    if (form.type === "pick") {
      update((t) => ({ ...t, picks: { ...t.picks, [form.kind]: { title: title.trim(), amount: value * rate } } }));
    } else {
      const e = { id: newId(), kind, title: title.trim(), amount: value, currency, rate, date: localDay(new Date()) };
      update((t) => ({ ...t, expenses: [e, ...t.expenses] }));
    }
    onClose();
  }

  return (
    <Sheet open title={form.type === "pick" ? COST_LABEL[form.kind] : "Masraf ekle"} onClose={onClose}>
      <Field
        label={expense ? "Tutar" : "Toplam tutar (herkes, bütün gezi)"}
        value={amount}
        onChangeText={setAmount}
        inputMode="decimal"
        placeholder="250"
        autoFocus
      />
      {amount && value === null ? <T kind="accent">Tutarı rakamla yaz, örneğin 1.250,50.</T> : null}
      <Chips options={MONEY} selected={[currency]} onPress={setCurrency} />
      {value !== null && currency !== trip.currency ? (
        <T kind="muted">Yaklaşık {money(value * rate, trip.currency)}</T>
      ) : null}
      {expense ? <Chips options={KINDS} selected={[kind]} onPress={setKind} /> : null}
      <Field
        label="Açıklama (isteğe bağlı)"
        value={title}
        onChangeText={setTitle}
        maxLength={60}
        placeholder={expense ? "Akşam yemeği" : "Firma ya da otel adı"}
      />
      <Button title="Kaydet" disabled={value === null} onPress={save} />
    </Sheet>
  );
}
