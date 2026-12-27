import type { MediaType } from "@momenta/shared";

/**
 * Tekrar tekrar bitirilen sevilen yapımların özel rozeti; adları `badges.repeat.titles.<key>` altında. Yalnızca ad ve
 * emoji: afiş, logo ya da replik kullanılmaz. Listede olmayan içerik genel rozetini alır (lib/repeat-badges.ts).
 */
const TITLES = [
  { key: "friends", type: "tv", year: 1994, names: ["Friends", "Sıkı Dostlar"], emoji: "☕" },
  { key: "avrupaYakasi", type: "tv", year: 2004, names: ["Avrupa Yakası"], emoji: "🛍️" },
  { key: "leylaMecnun", type: "tv", year: 2011, names: ["Leyla ile Mecnun"], emoji: "⛵" },
  { key: "behzat", type: "tv", year: 2010, names: ["Behzat Ç.: Bir Ankara Polisiyesi", "Behzat Ç."], emoji: "🕵️" },
  { key: "kurtlarVadisi", type: "tv", year: 2003, names: ["Kurtlar Vadisi"], emoji: "🐺" },
  { key: "cocuklarDuymasin", type: "tv", year: 2002, names: ["Çocuklar Duymasın"], emoji: "🤫" },
  { key: "askiMemnu", type: "tv", year: 2008, names: ["Aşk-ı Memnu"], emoji: "🥀" },
  { key: "yaprakDokumu", type: "tv", year: 2006, names: ["Yaprak Dökümü"], emoji: "🍂" },
  { key: "ezel", type: "tv", year: 2009, names: ["Ezel"], emoji: "♟️" },
  { key: "gibi", type: "tv", year: 2021, names: ["Gibi"], emoji: "🤷" },
  { key: "seinfeld", type: "tv", year: 1989, names: ["Seinfeld"], emoji: "🥨" },
  { key: "office", type: "tv", year: 2005, names: ["The Office"], emoji: "📎" },
  { key: "breakingBad", type: "tv", year: 2008, names: ["Breaking Bad"], emoji: "⚗️" },
  { key: "gameOfThrones", type: "tv", year: 2011, names: ["Game of Thrones"], emoji: "❄️" },
  { key: "himym", type: "tv", year: 2005, names: ["How I Met Your Mother"], emoji: "☂️" },
  { key: "gilmore", type: "tv", year: 2000, names: ["Gilmore Girls"], emoji: "🧣" },
  { key: "dexter", type: "tv", year: 2006, names: ["Dexter"], emoji: "🌙" },
  { key: "sherlock", type: "tv", year: 2010, names: ["Sherlock"], emoji: "🔎" },
  { key: "strangerThings", type: "tv", year: 2016, names: ["Stranger Things"], emoji: "🚲" },
  { key: "hababam", type: "movie", year: 1975, names: ["Hababam Sınıfı"], emoji: "🏫" },
  { key: "neseliGunler", type: "movie", year: 1978, names: ["Neşeli Günler"], emoji: "🍋" },
  { key: "tosunPasa", type: "movie", year: 1976, names: ["Tosun Paşa"], emoji: "🎩" },
  { key: "sutKardesler", type: "movie", year: 1976, names: ["Süt Kardeşler"], emoji: "👻" },
  { key: "gora", type: "movie", year: 2004, names: ["G.O.R.A.", "G.O.R.A"], emoji: "🛸" },
  { key: "vizontele", type: "movie", year: 2001, names: ["Vizontele"], emoji: "📡" },
  {
    key: "lotr",
    type: "movie",
    year: 2001,
    names: ["The Lord of the Rings: The Fellowship of the Ring", "Yüzüklerin Efendisi: Yüzük Kardeşliği"],
    emoji: "💍",
  },
  {
    key: "harryPotter",
    type: "movie",
    year: 2001,
    names: [
      "Harry Potter and the Philosopher's Stone",
      "Harry Potter and the Sorcerer's Stone",
      "Harry Potter ve Felsefe Taşı",
    ],
    emoji: "🦉",
  },
  {
    key: "starWars",
    type: "movie",
    year: 1977,
    names: [
      "Star Wars",
      "Star Wars: Episode IV - A New Hope",
      "Yıldız Savaşları",
      "Yıldız Savaşları: Bölüm IV - Yeni Bir Umut",
    ],
    emoji: "🌌",
  },
  { key: "matrix", type: "movie", year: 1999, names: ["The Matrix", "Matrix"], emoji: "💊" },
  { key: "titanic", type: "movie", year: 1997, names: ["Titanic", "Titanik"], emoji: "🚢" },
  { key: "homeAlone", type: "movie", year: 1990, names: ["Home Alone", "Evde Tek Başına"], emoji: "🎄" },
  { key: "backToTheFuture", type: "movie", year: 1985, names: ["Back to the Future", "Geleceğe Dönüş"], emoji: "⏰" },
  { key: "godfather", type: "movie", year: 1972, names: ["The Godfather", "Baba"], emoji: "🌹" },
  { key: "interstellar", type: "movie", year: 2014, names: ["Interstellar", "Yıldızlararası"], emoji: "🪐" },
  { key: "spiritedAway", year: 2001, names: ["Spirited Away", "Ruhların Kaçışı"], emoji: "♨️" },
  { key: "naruto", type: "anime", year: 2002, names: ["Naruto"], emoji: "🍜" },
  { key: "onePiece", type: "anime", year: 1999, names: ["One Piece"], emoji: "🏴" },
  { key: "deathNote", type: "anime", year: 2006, names: ["Death Note"], emoji: "🍎" },
  { key: "attackOnTitan", type: "anime", year: 2013, names: ["Attack on Titan"], emoji: "🧱" },
  { key: "madonna", type: "book", names: ["Kürk Mantolu Madonna", "Madonna in a Fur Coat"], emoji: "🖼️" },
  { key: "kucukPrens", type: "book", names: ["Küçük Prens", "The Little Prince", "Le Petit Prince"], emoji: "🌟" },
  {
    key: "orwell1984",
    type: "book",
    names: ["1984", "Bin Dokuz Yüz Seksen Dört", "Nineteen Eighty-Four"],
    emoji: "👁️",
  },
  { key: "witcher3", type: "game", names: ["The Witcher 3: Wild Hunt"], emoji: "🃏" },
  {
    key: "skyrim",
    type: "game",
    names: ["The Elder Scrolls V: Skyrim", "The Elder Scrolls V: Skyrim Special Edition"],
    emoji: "🐉",
  },
  { key: "minecraft", type: "game", names: ["Minecraft"], emoji: "⛏️" },
] as const satisfies readonly {
  key: string;
  /** Yoksa türe bakılmaz (ör. film ya da anime olarak kayıtlı). */
  type?: MediaType;
  /** Aynı adlı başka yapımlarla (ör. The Office uyarlamaları) karışmasın. */
  year?: number;
  names: readonly string[];
  emoji: string;
}[];

export type RepeatTitle = (typeof TITLES)[number]["key"];

const plain = (s: string) =>
  s
    .toLocaleLowerCase("en")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/ı/g, "i")
    .replace(/[^\p{L}\p{N}]/gu, "");

/** İçeriğin özel rozeti; ad tam uymalı (devam filmleri kendi başına), yıl bilinmiyorsa ada güvenilir. */
export function repeatTitleOf(media: { type: MediaType; names: string[]; year: number | null }) {
  const names = new Set(media.names.map(plain));
  return (
    TITLES.find(
      (x) =>
        (!("type" in x) || x.type === media.type) &&
        (!("year" in x) || media.year === null || Math.abs(x.year - media.year) <= 1) &&
        x.names.some((n) => names.has(plain(n))),
    ) ?? null
  );
}
