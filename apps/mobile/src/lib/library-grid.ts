/** Kütüphane panelinin ölçüsü sol menüyü içermez. İki yanda 20'şer puan boşluk var. */
export function libraryGrid(paneWidth: number, gap: number) {
  const usable = Math.max(0, paneWidth - 40);
  const columns = Math.max(3, Math.min(7, Math.floor((usable + gap) / (132 + gap))));
  return { columns, cell: Math.max(1, Math.floor((usable - gap * (columns - 1)) / columns)) };
}
