import {
  CREATION_KIND_LABELS_EN,
  CREATION_KIND_LABELS_TR,
  LIBRARY_SECTION_LABELS_EN,
  LIBRARY_SECTION_LABELS_TR,
  MEDIA_TYPE_LABELS_EN,
  MEDIA_TYPE_LABELS_TR,
  OWNED_PLATFORM_LABELS_EN,
  OWNED_PLATFORM_LABELS_TR,
  creationLinkError as sharedCreationLinkError,
  libraryStatusLabel as sharedLibraryStatusLabel,
  youtubeChannelStatusLabel,
  type LibraryStatus,
  type MediaType,
  type ReadFormat,
  type YoutubeKind,
} from "@momenta/shared";

import { getLocale, t } from "@/lib/i18n";

/** Paylaşılan paketteki etiketlerin seçili dile göre sürümleri (render sırasında çağır). */
export const mediaTypeLabels = () => (getLocale() === "en" ? MEDIA_TYPE_LABELS_EN : MEDIA_TYPE_LABELS_TR);
export const librarySectionLabels = () =>
  getLocale() === "en" ? LIBRARY_SECTION_LABELS_EN : LIBRARY_SECTION_LABELS_TR;
export const ownedPlatformLabels = () => (getLocale() === "en" ? OWNED_PLATFORM_LABELS_EN : OWNED_PLATFORM_LABELS_TR);
export const creationKindLabels = () => (getLocale() === "en" ? CREATION_KIND_LABELS_EN : CREATION_KIND_LABELS_TR);

/** Manga / novel alt etiketi: "Manhwa", "Manhua", "One-shot", "Light novel". */
export const readFormatLabel = (f: ReadFormat) => t(`mediaDetail.readFormat.${f}`);

/** Kartlarda tür etiketi: manhwa / manhua, YouTube kanalı / serisi gibi alt etiket varsa o, yoksa tür adı. */
export const typeLabelOf = (item: { type: MediaType; readFormat?: ReadFormat | null; ytKind?: YoutubeKind | null }) =>
  item.readFormat
    ? readFormatLabel(item.readFormat)
    : item.ytKind
      ? t(`youtube.kind.${item.ytKind}`)
      : (mediaTypeLabels()[item.type] ?? item.type);

/** `sub`: alt tür ("channel" → YouTube kanalında "Takip ediyorum"). */
export const libraryStatusLabel = (type: MediaType, status: LibraryStatus, sub?: string | null) =>
  type === "youtube" && sub === "channel"
    ? youtubeChannelStatusLabel(status, getLocale())
    : sharedLibraryStatusLabel(type, status, getLocale());

/** Bir grup içerik için "sonra" durumunun adı: hepsinde aynıysa o ("İzleyeceğim"), karışıksa ortak ad ("Sonra"). */
export function plannedLabel(types: MediaType[]): string {
  const labels = new Set(types.map((type) => libraryStatusLabel(type, "planned")));
  return labels.size === 1 ? [...labels][0] : t("search.pick.planned");
}

export const creationLinkError = (kind: string, url: string) => sharedCreationLinkError(kind, url, getLocale());

/** Platform adının kısa hâli (kart rozeti, çipler): "Amazon Prime Video" → "Prime Video", "Disney Plus" → "Disney+". */
export function shortProvider(name: string): string {
  const fixed: Record<string, string> = {
    "Amazon Prime Video": "Prime Video",
    "Disney Plus": "Disney+",
    "Apple TV Plus": "Apple TV+",
    "Apple TV": "Apple TV+",
    "TOD TV": "TOD",
    "YouTube Premium": "YouTube",
  };
  return fixed[name] ?? name;
}
