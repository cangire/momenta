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
  type LibraryStatus,
  type MediaType,
} from "@momenta/shared";

import { getLocale } from "@/lib/i18n";

/** Paylaşılan paketteki etiketlerin seçili dile göre sürümleri (render sırasında çağır). */
export const mediaTypeLabels = () => (getLocale() === "en" ? MEDIA_TYPE_LABELS_EN : MEDIA_TYPE_LABELS_TR);
export const librarySectionLabels = () =>
  getLocale() === "en" ? LIBRARY_SECTION_LABELS_EN : LIBRARY_SECTION_LABELS_TR;
export const ownedPlatformLabels = () => (getLocale() === "en" ? OWNED_PLATFORM_LABELS_EN : OWNED_PLATFORM_LABELS_TR);
export const creationKindLabels = () => (getLocale() === "en" ? CREATION_KIND_LABELS_EN : CREATION_KIND_LABELS_TR);

export const libraryStatusLabel = (type: MediaType, status: LibraryStatus) =>
  sharedLibraryStatusLabel(type, status, getLocale());

export const creationLinkError = (kind: string, url: string) => sharedCreationLinkError(kind, url, getLocale());
