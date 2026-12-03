import { useLocalSearchParams } from "expo-router";

import { LegalPage } from "@/components/legal-page";
import { LEGAL_DOCS, type LegalDocId } from "@/lib/legal";

/** Uygulama içinden açılan yasal metin: /legal?doc=privacy|terms|kvkk|delete */
export default function LegalScreen() {
  const { doc } = useLocalSearchParams<{ doc?: string }>();
  const id: LegalDocId = LEGAL_DOCS.find((x) => x === doc) ?? "privacy";
  return <LegalPage id={id} />;
}
