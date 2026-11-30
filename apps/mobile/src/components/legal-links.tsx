import { Link } from "expo-router";
import { Fragment } from "react";
import { StyleSheet, Text, type TextStyle } from "react-native";

import { legalData, legalHref, type LegalDocId } from "@/lib/legal";

/** Metin içinde dokunulabilir yasal bağlantı (kayıt ekranı, üyelik ekranı). */
export function LegalLink({ doc, style }: { doc: LegalDocId; style?: TextStyle }) {
  return (
    <Link href={legalHref(doc)}>
      <Text style={[styles.link, style]}>{legalData().docs[doc].title}</Text>
    </Link>
  );
}

/** "Gizlilik Politikası · Kullanım Şartları · KVKK Aydınlatma Metni" satırı. */
export function LegalLinks({ style }: { style?: TextStyle }) {
  const docs: LegalDocId[] = ["privacy", "terms", "kvkk"];
  return (
    <Text style={[styles.row, style]}>
      {docs.map((d, i) => (
        <Fragment key={d}>
          {i > 0 ? " · " : null}
          <LegalLink doc={d} style={style} />
        </Fragment>
      ))}
    </Text>
  );
}

const styles = StyleSheet.create({
  link: { textDecorationLine: "underline" },
  row: { textAlign: "center" },
});
