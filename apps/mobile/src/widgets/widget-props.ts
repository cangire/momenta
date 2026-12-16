/**
 * Ana ekran widget'ının verisi (iOS ve Android ortak). Widget ayrı bir çalışma ortamında çalışır: uygulamanın
 * modüllerini (i18n dahil) içe aktaramaz, bu yüzden metinler de hazır olarak buradan gelir. Oluşturan:
 * lib/widget-sync.ts.
 */
export interface WidgetRow {
  id: string;
  title: string;
  /** İlerleme ("S2 · B5") ya da tarih ("Yarın · 3. bölüm"). */
  detail: string;
}

export interface MomentaWidgetProps {
  signedIn: boolean;
  current: WidgetRow[];
  upcoming: WidgetRow[];
  strings: {
    current: string;
    upcoming: string;
    empty: string;
    signedOut: string;
  };
}

export const EMPTY_WIDGET: MomentaWidgetProps = {
  signedIn: false,
  current: [],
  upcoming: [],
  strings: {
    current: "Devam ettiklerin",
    upcoming: "Yaklaşanlar",
    empty: "Momenta'da izlediğin, okuduğun ya da oynadığın bir şeye başla; burada görünsün.",
    signedOut: "Momenta'ya giriş yap.",
  },
};
