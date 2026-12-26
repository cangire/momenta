import { StyleSheet } from "react-native";

import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";

export const styles = StyleSheet.create({
  pickStart: { marginTop: 8 },
  // Çubuk ekranın iki kenarına uzansın (sayfanın yan boşluğu kadar taşar).
  pickBar: { marginHorizontal: -20 },
  discoverButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginTop: 14,
    padding: 14,
    borderRadius: 14,
    backgroundColor: colors.surface,
  },
  discoverTitle: { color: colors.text, fontSize: 15, fontWeight: "800" },
  discoverHint: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
  filterButton: { flexDirection: "row", alignItems: "center", gap: 5 },
  people: { gap: 14, paddingVertical: 8 },
  personRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  flex: { flex: 1 },
  personName: { color: colors.text, fontSize: 16, fontWeight: "700" },
  personRole: {
    color: colors.accent,
    fontSize: 12,
    fontWeight: "700",
    marginTop: 1,
  },
  personKnown: { color: colors.textMuted, fontSize: 12, marginTop: 1 },
  container: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: 20 },
  // Önerilerin sonuçların üstünde açılması için sıfır yükseklikli çapa.
  suggestAnchor: { height: 0, zIndex: 10 },
  heading: {
    color: colors.text,
    fontSize: 28,
    fontFamily: fonts.display,
    marginTop: 8,
    marginBottom: 16,
  },
  spinner: { marginTop: 24 },
  message: {
    color: colors.textMuted,
    fontSize: 15,
    marginTop: 24,
    textAlign: "center",
  },
  list: { paddingBottom: 24 },
  // ScrollView varsayılan olarak küçülebilir (flexShrink: 1); uzun listede çipler yarım kalmasın.
  filterRow: { marginTop: 12 },
  filterChip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  filterChipSelected: {
    backgroundColor: colors.accentFill,
    borderColor: colors.accent,
  },
  filterText: { color: colors.textMuted, fontSize: 14, fontWeight: "600" },
  filterTextSelected: { color: colors.text },
  sortRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    marginTop: 12,
  },
  sortLabel: { color: colors.textMuted, fontSize: 13 },
  sortOption: { color: colors.textMuted, fontSize: 13, fontWeight: "600" },
  sortOptionSelected: { color: colors.accent, fontWeight: "800" },
  sectionHeader: {
    color: colors.text,
    fontSize: 18,
    fontFamily: fonts.display,
    marginTop: 20,
    marginBottom: 4,
  },
  sectionCount: { color: colors.textMuted, fontSize: 15, fontWeight: "600" },
  separator: { height: 1, backgroundColor: colors.border },
  youtubeButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: 16,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  missing: { color: colors.accent, fontSize: 14, fontWeight: "600", textAlign: "center", paddingVertical: 12 },
  youtubeText: { color: colors.textSoft, fontSize: 14, fontWeight: "700" },
  attribution: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 16,
    marginTop: 20,
    textAlign: "center",
  },
});
