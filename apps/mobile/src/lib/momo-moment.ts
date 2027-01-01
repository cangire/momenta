import type { LibraryStatus } from "@momenta/shared";

/** Kütüphanede az önce olan şey: başlandı, ilerletildi ya da bitirildi. Listeye eklemede Momo susar. */
export interface MomoMoment {
  mediaId: string;
  kind: Exclude<LibraryStatus, "planned" | "dropped"> | "progress";
  episode?: number;
  season?: number;
  /** İlerlemeden önceki yer. */
  from?: { season: number; episode: number };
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
