import type { LibraryStatus } from "@momenta/shared";

/** Kütüphanede az önce olan şey: eklendi, başlandı, ilerletildi ya da bitirildi. */
export interface DenizMoment {
  mediaId: string;
  kind: Exclude<LibraryStatus, "dropped"> | "progress";
  episode?: number;
}

const momentListeners = new Set<(m: DenizMoment) => void>();

export function emitDenizMoment(moment: DenizMoment) {
  momentListeners.forEach((l) => l(moment));
}

export function onDenizMoment(listener: (m: DenizMoment) => void): () => void {
  momentListeners.add(listener);
  return () => {
    momentListeners.delete(listener);
  };
}
