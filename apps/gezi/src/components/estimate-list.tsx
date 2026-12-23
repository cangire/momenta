import { Row, T } from "@/components/ui";
import { COST_KINDS, COST_LABEL } from "@/lib/labels";
import { money } from "@/lib/money";
import { sumCosts, type Costs } from "@/lib/plan";
import type { Currency } from "@/lib/types";

export function EstimateList({ costs, currency }: { costs: Costs; currency: Currency }) {
  return (
    <>
      {COST_KINDS.filter((k) => costs[k]).map((k) => (
        <Row key={k}>
          <T kind="muted" style={{ flex: 1 }}>
            {COST_LABEL[k]}
          </T>
          <T>{money(costs[k]!, currency)}</T>
        </Row>
      ))}
      <Row>
        <T kind="label" style={{ flex: 1 }}>
          Toplam
        </T>
        <T kind="label">{money(sumCosts(costs), currency)}</T>
      </Row>
    </>
  );
}
