/**
 * Karışık sıra: her turda listedeki her şey bir kez gelir, tur bitince yeniden karılır. Aynısı art arda gelmez
 * (`last`: listeden önce gelmiş olan).
 */
export function shuffled<T>(items: T[], last?: T): () => T {
  let round: T[] = [];
  return () => {
    if (!round.length) {
      round = [...items];
      for (let i = round.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [round[i], round[j]] = [round[j], round[i]];
      }
      if (round.length > 1 && round[0] === last) round.push(round.shift()!);
    }
    return (last = round.shift()!);
  };
}
