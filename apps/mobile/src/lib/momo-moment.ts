import type { LibraryStatus } from "@momenta/shared";

/** Kütüphanede az önce olan şey: eklendi, başlandı, ilerletildi ya da bitirildi. */
export interface MomoMoment {
  mediaId: string;
  kind: Exclude<LibraryStatus, "dropped"> | "progress";
  episode?: number;
}

const momentListeners = new Set<(m: MomoMoment) => void>();

export function emitMomoMoment(moment: MomoMoment) {
  momentListeners.forEach((l) => l(moment));
}

export function onMomoMoment(listener: (m: MomoMoment) => void): () => void {
  momentListeners.add(listener);
  return () => {
    momentListeners.delete(listener);
  };
}
