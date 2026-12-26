/** "Bitirdim" kaydedilince haber verir (rozet kutlaması). Tam ekran pencere açıkken bekletilir, kapanınca bir kez çalışır. */
type Listener = () => void;

const listeners = new Set<Listener>();
let held = 0;
let waiting = false;

export function emitFinished() {
  if (held > 0) {
    waiting = true;
    return;
  }
  listeners.forEach((l) => l());
}

export function onFinished(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Pencere açıldı; dönen fonksiyon kapanınca çağrılır. */
export function holdFinished(): () => void {
  held++;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    held--;
    if (held === 0 && waiting) {
      waiting = false;
      emitFinished();
    }
  };
}
