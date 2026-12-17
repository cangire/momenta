import type { MomentaWidgetProps } from "./widget-props";

/**
 * Widget olmayan platformlar (web) ve tip denetimi için boş karşılık. iOS / Android'de Metro
 * momenta-widget.ios.tsx / momenta-widget.android.tsx dosyasını seçer. Uygulama bu modülü yalnızca widget yerel
 * modülü varken (yeni derleme) içe aktarır: lib/widget-sync.ts.
 */
const MomentaWidget = {
  updateSnapshot(_props: MomentaWidgetProps): void {},
  reload(): void {},
};

export default MomentaWidget;
