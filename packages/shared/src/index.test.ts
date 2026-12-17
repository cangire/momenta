// Paylaşılan saf yardımcılar: `node --test` (Node'un yerleşik test koşucusu, tip ayıklama ile; ek paket yok).
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  creationLinkError,
  formatMoney,
  hasReadProgress,
  isReadSeries,
  isSquareCover,
  librarySectionOf,
  libraryStatusLabel,
  LIBRARY_SECTION_LABELS_EN,
  LIBRARY_SECTION_LABELS_TR,
  LIBRARY_SECTION_ORDER,
  MEDIA_TYPES,
  MEDIA_TYPE_LABELS_EN,
  MEDIA_TYPE_LABELS_TR,
  CREATION_KIND_LABELS_EN,
  CREATION_KIND_LABELS_TR,
  CREATION_MEDIA_TYPE,
  youtubeChannelStatusLabel,
  type CreationKind,
  type MediaType,
} from "./index.ts";

describe("etiket tabloları", () => {
  it("her içerik türünün iki dilde de adı var", () => {
    for (const type of MEDIA_TYPES) {
      assert.ok(MEDIA_TYPE_LABELS_TR[type], `tr: ${type}`);
      assert.ok(MEDIA_TYPE_LABELS_EN[type], `en: ${type}`);
    }
  });
  it("her kütüphane bölümünün iki dilde adı var ve sırada bir kez geçer", () => {
    assert.equal(new Set(LIBRARY_SECTION_ORDER).size, LIBRARY_SECTION_ORDER.length);
    for (const s of LIBRARY_SECTION_ORDER) {
      assert.ok(LIBRARY_SECTION_LABELS_TR[s]);
      assert.ok(LIBRARY_SECTION_LABELS_EN[s]);
    }
  });
  it("her eser türünün adı ve kütüphane türü var", () => {
    for (const kind of Object.keys(CREATION_KIND_LABELS_TR) as CreationKind[]) {
      assert.ok(CREATION_KIND_LABELS_EN[kind]);
      assert.ok(MEDIA_TYPES.includes(CREATION_MEDIA_TYPE[kind]));
    }
  });
});

describe("libraryStatusLabel", () => {
  it("türe göre fiil (tr / en)", () => {
    assert.equal(libraryStatusLabel("movie", "completed"), "İzledim");
    assert.equal(libraryStatusLabel("game", "in_progress"), "Oynuyorum");
    assert.equal(libraryStatusLabel("podcast", "planned"), "Dinleyeceğim");
    assert.equal(libraryStatusLabel("manga", "completed", "en"), "Read");
  });
  it("bıraktım her türde aynı", () => {
    for (const type of MEDIA_TYPES) {
      assert.equal(libraryStatusLabel(type, "dropped"), "Bıraktım");
      assert.equal(libraryStatusLabel(type, "dropped", "en"), "Dropped");
    }
  });
  it("her tür ve durum için boş olmayan etiket", () => {
    for (const type of MEDIA_TYPES)
      for (const status of ["planned", "in_progress", "completed"] as const) {
        assert.ok(libraryStatusLabel(type, status));
        assert.ok(libraryStatusLabel(type, status, "en"));
      }
  });
  it("bilinmeyen tür (yeni sunucu türü) çökmez, genel etiket döner", () => {
    assert.equal(libraryStatusLabel("hologram" as MediaType, "completed"), "Bitirdim");
    assert.equal(libraryStatusLabel("hologram" as MediaType, "planned", "en"), "On my list");
  });
  it("YouTube kanalı takip dilinde", () => {
    assert.equal(youtubeChannelStatusLabel("in_progress"), "Takip ediyorum");
    assert.equal(youtubeChannelStatusLabel("planned", "en"), "Want to follow");
  });
});

describe("librarySectionOf", () => {
  it("planlanan: sahip olunan sırada, olmayan istek listesinde", () => {
    assert.equal(librarySectionOf({ status: "planned", owned: true }), "backlog");
    assert.equal(librarySectionOf({ status: "planned", owned: false }), "wishlist");
  });
  it("devam eden oyun 'oynuyorum', diğerleri durumun kendisi", () => {
    assert.equal(librarySectionOf({ status: "in_progress", owned: false, media: { type: "game" } }), "playing");
    assert.equal(librarySectionOf({ status: "in_progress", owned: false, media: { type: "tv" } }), "in_progress");
    assert.equal(librarySectionOf({ status: "in_progress", owned: false, media: { type: "music" } }), "listening");
    assert.equal(librarySectionOf({ status: "completed", owned: false, media: { type: "music" } }), "completed");
    assert.equal(librarySectionOf({ status: "completed", owned: true }), "completed");
    assert.equal(librarySectionOf({ status: "dropped", owned: false }), "dropped");
  });
});

describe("tür yardımcıları", () => {
  it("okuma serileri ve ilerleme", () => {
    assert.ok(isReadSeries("manga") && isReadSeries("novel"));
    assert.ok(!isReadSeries("book"));
    assert.ok(hasReadProgress("comic"));
    assert.ok(!hasReadProgress("movie"));
  });
  it("kare kapak (müzik, podcast)", () => {
    assert.ok(isSquareCover("music"));
    assert.ok(!isSquareCover("movie"));
    assert.ok(!isSquareCover(null));
  });
});

describe("formatMoney", () => {
  it("TL Türkçe biçimde, dolar / avro önde simgeyle", () => {
    assert.equal(formatMoney(114122, "TRY"), "1.141,22 ₺");
    assert.equal(formatMoney(2999, "USD"), "$29.99");
    assert.equal(formatMoney(500, "EUR"), "€5.00");
  });
  it("bilinmeyen para birimi sonda, yoksa yalnızca sayı", () => {
    assert.equal(formatMoney(1000, "GBP"), "10.00 GBP");
    assert.equal(formatMoney(1000, null), "10.00");
  });
});

describe("creationLinkError", () => {
  it("boş bağlantı: türe özel zorunluluk mesajı", () => {
    assert.match(creationLinkError("music", "  ")!, /Spotify/);
    assert.equal(creationLinkError("bilinmeyen", ""), "Bir bağlantı ekle.");
  });
  it("https olmayan ve geçersiz bağlantılar", () => {
    assert.equal(creationLinkError("book", "http://example.com"), "Bağlantı https:// ile başlamalı.");
    assert.equal(creationLinkError("book", "çöp"), "Bağlantı geçersiz.");
    assert.equal(creationLinkError("book", "https://localhost/x"), "Bağlantı geçersiz.");
    assert.equal(creationLinkError("book", "https://127.0.0.1/x"), "Bağlantı geçersiz.");
  });
  it("film / dizi / animasyon yalnızca video sitesi", () => {
    assert.equal(creationLinkError("film", "https://www.youtube.com/watch?v=x"), null);
    assert.equal(creationLinkError("series", "https://m.youtube.com/watch?v=x"), null);
    assert.equal(creationLinkError("animation", "https://vimeo.com/1"), null);
    assert.ok(creationLinkError("film", "https://example.com/film"));
  });
  it("alan adı taklidi geçmez (youtube.com.evil.com)", () => {
    assert.ok(creationLinkError("film", "https://youtube.com.evil.com/x"));
    assert.ok(creationLinkError("film", "https://notyoutube.com/x"));
  });
  it("oyun: Steam, itch.io ya da video", () => {
    assert.equal(creationLinkError("game", "https://store.steampowered.com/app/1"), null);
    assert.equal(creationLinkError("game", "https://dev.itch.io/oyun"), null);
    assert.equal(creationLinkError("game", "https://youtu.be/x"), null);
    assert.ok(creationLinkError("game", "https://example.com"));
  });
  it("müzik: YouTube ya da Spotify; makale ve kitap her https bağlantı", () => {
    assert.equal(creationLinkError("music", "https://open.spotify.com/track/1"), null);
    assert.ok(creationLinkError("music", "https://vimeo.com/1"));
    assert.equal(creationLinkError("article", "https://blog.example.com/yazi"), null);
  });
  it("İngilizce mesajlar", () => {
    assert.equal(creationLinkError("book", "http://example.com", "en"), "The link must start with https://.");
  });
});
