import Ionicons from "@expo/vector-icons/Ionicons";
import { router, type Href } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { colors } from "@/constants/colors";

interface Topic {
  key: string;
  icon: keyof typeof Ionicons.glyphMap;
  iconColor?: string;
  title: string;
  intro?: string;
  steps: string[];
  links?: { label: string; url: string }[];
  /** Uygulama içi kısayol. */
  go?: { label: string; href: Href };
}

const TOPICS: Topic[] = [
  {
    key: "library",
    icon: "albums",
    title: "Kütüphane ve durumlar",
    intro: "Film, dizi, anime, oyun, kitap, makale, müzik ve podcast tek yerde.",
    steps: [
      "Ara sekmesinden bir şey bul, sayfasında İzledim / İzliyorum / İzleyeceğim (oyunda Oynadım…, kitapta Okudum…) seç.",
      "Aynı yerden 10 üzerinden puan verebilir, yorum yazabilirsin. Spoiler içeriyorsa işaretle, gizli gösterilir.",
      "Dizi ve animelerde “İlerleme” kartıyla kaldığın bölümü işaretle: “Sonraki bölümü izledim”; son bölümde otomatik “izledim” olur.",
      "Kütüphanem'de içerikler bölüm bölüm durur: Devam edenler, Sırada, İstek listesi, Bitti. Bir bölümün tamamı için “Tümü”ne dokun.",
      "Çok şey eklemek için Kütüphanem → “+ Toplu ekle”: ara, birden çok seç, hepsine tek seferde durum ver.",
    ],
    go: { label: "Kütüphaneme git", href: "/library" },
  },
  {
    key: "steam",
    icon: "logo-steam",
    iconColor: "#C7D5E0",
    title: "Steam nasıl bağlanır?",
    steps: [
      "Kütüphanem → Hesap bağlantıları → Steam → “Bağla”.",
      "Açılan Steam sayfasında giriş yap. Şifreni Steam'e girersin; Momenta şifreni görmez, yalnızca Steam kimliğini alır.",
      "Geri dönünce oyunların, oynama sürelerin ve istek listen gelir. Sonradan “Senkronize et” ile güncelleyebilirsin.",
      "Oyunlar gelmiyorsa Steam profilinin “Oyun ayrıntıları” herkese açık olmalı: Steam → Profili düzenle → Gizlilik ayarları.",
    ],
    links: [{ label: "Steam gizlilik ayarları", url: "https://steamcommunity.com/my/edit/settings" }],
    go: { label: "Hesap bağlantılarını aç", href: "/library" },
  },
  {
    key: "xbox",
    icon: "logo-xbox",
    iconColor: "#5DC21E",
    title: "Xbox nasıl bağlanır?",
    intro: "Microsoft'un herkese açık bir API'si olmadığı için OpenXBL (xbl.io) üzerinden bağlanıyoruz.",
    steps: [
      "xbl.io'ya Microsoft hesabınla gir (Türkiye'den açılmazsa VPN gerekebilir).",
      "Profil sayfandaki “API Key”i kopyala.",
      "Kütüphanem → Hesap bağlantıları → Xbox → “Bağla”, anahtarı yapıştır.",
      "Oynadığın oyunlar (Game Pass dahil) gelir. Anahtar yalnızca oyun geçmişini okumak için kullanılır, kimseye gösterilmez.",
    ],
    links: [{ label: "xbl.io", url: "https://xbl.io/" }],
  },
  {
    key: "video",
    icon: "film",
    iconColor: "#E50914",
    title: "Netflix, Letterboxd, IMDb, AniList aktarma",
    intro: "İzlediklerini tek tek eklemek yerine platformlardan toplu aktar. Durumlar ve puanlar da gelir.",
    steps: [
      "Netflix: Hesap → Profil → İzleme etkinliği → en alttaki “Tümünü indir” (CSV).",
      "Letterboxd: Ayarlar → Data → “Export your data” (zip).",
      "IMDb: Puanlarım ya da İzleme listesi → üç nokta → “Export” (CSV).",
      "AniList: yalnızca kullanıcı adın yeter (profil herkese açık olmalı).",
      "MyAnimeList: Profil → Export → Anime List (.xml.gz).",
      "Kütüphanem → Hesap bağlantıları → “Film, dizi, anime aktar” → kaynağı seç, dosyayı ver, kontrol et, “Ekle”.",
    ],
    go: { label: "Aktarma ekranını aç", href: "/video-import" },
  },
  {
    key: "spotify",
    icon: "musical-notes",
    iconColor: "#1DB954",
    title: "Spotify verini nasıl alırsın?",
    intro:
      "Spotify yeni uygulamaların hesap bağlamasını 5 kişiyle sınırladığı için kitaplığını dosyayla aktarıyoruz. Bir kez yapman yeterli.",
    steps: [
      "Spotify hesabına gir: Hesap → Gizlilik ayarları.",
      "“Verilerini indir” bölümünde yalnızca “Hesap verileri”ni seç ve iste.",
      "Spotify birkaç gün içinde e-postayla indirme bağlantısı yollar; my_spotify_data.zip dosyasını indir.",
      "Kütüphanem → Hesap bağlantıları → “Spotify / YouTube Music'ten aktar” → Spotify → dosyayı seç (zip'i açmana gerek yok).",
      "Eşleşenleri kontrol et, istemediklerini çıkar, “Ekle”. İstersen sanatçıları da takip et; yeni albümleri haber veririz.",
    ],
    links: [{ label: "Spotify gizlilik sayfası", url: "https://www.spotify.com/account/privacy/" }],
    go: { label: "Aktarma ekranını aç", href: "/music-import" },
  },
  {
    key: "youtube",
    icon: "logo-youtube",
    iconColor: "#FF0033",
    title: "YouTube Music verini nasıl alırsın?",
    intro: "YouTube Music'in resmî bir bağlantı yolu yok; Google Takeout ile birkaç dakikada alınıyor.",
    steps: [
      "Google Takeout'u aç, “Tümünün seçimini kaldır”a dokun.",
      "Yalnızca “YouTube ve YouTube Music”i işaretle; “Tüm YouTube verileri dahil”den yalnızca “müzik”i seç.",
      "Dışa aktarmayı oluştur; hazır olunca (genelde dakikalar) zip'i indir.",
      "Kütüphanem → Hesap bağlantıları → “Spotify / YouTube Music'ten aktar” → YouTube Music → dosyayı seç.",
    ],
    links: [{ label: "Google Takeout", url: "https://takeout.google.com/" }],
    go: { label: "Aktarma ekranını aç", href: "/music-import" },
  },
  {
    key: "assistant",
    icon: "sparkles",
    title: "Asistan: “Bu akşam ne izlesem?”",
    steps: [
      "Ana sayfadaki “Asistana sor” çubuğuna dokun, ne istediğini yaz: süre, ruh hali, kiminle, platform…",
      "Asistan izleyeceğim listenden ve sana özel önerilerden 3-5 seçenek, gerekçesi ve Türkiye'de izlenebildiği platformlarla birlikte verir.",
      "Kütüphanen ve puanların arttıkça seçimler sana daha uygun olur. Günde 20 soru hakkın var.",
    ],
    go: { label: "Asistanı aç", href: "/assistant" },
  },
  {
    key: "recommend",
    icon: "paper-plane",
    title: "Öneri sistemi nasıl çalışır?",
    steps: [
      "Öneri yalnızca karşılıklı takipleştiğin arkadaşlarına gönderilir (yabancılardan spam gelmesin diye).",
      "Bir içeriğin sayfasında “Arkadaşına öner”e dokun, kişileri seç, istersen not ekle.",
      "Arkadaşının ana sayfasında “Sana önerilenler” rafında görünür; Akış sekmesinde kırmızı rozet çıkar.",
      "Her önerinin altında bir sohbet açılır: ne düşündüğünüzü orada konuşursunuz. Yeni mesajlar anında gelir.",
      "Aynı şeyi aynı kişiye tekrar önermeye çalışırsan seni var olan sohbete yönlendiririz.",
    ],
    go: { label: "Önerilerimi aç", href: "/inbox" },
  },
  {
    key: "groups",
    icon: "chatbubbles",
    title: "Grup sohbeti (kitap kulübü, film gecesi)",
    steps: [
      "Bir kitabın, filmin ya da makalenin sayfasında “Grup sohbeti”ne dokun (ya da Öneriler → Gruplar → Yeni grup).",
      "Gruba bir ad ver, karşılıklı takipleştiğin arkadaşlarını seç. Sonradan da kişi ekleyebilirsin (en fazla 50).",
      "Sonu ya da sürprizi anlatacaksan mesajını göz simgesiyle spoiler işaretle; diğerleri dokununca görür.",
      "Yeni mesajlar anında gelir; zilde grup başına tek satırda toplanır. İstediğin zaman gruptan ayrılabilirsin.",
      "“İzleme planla” ile gün ve saat seç: gruptakilere bildirim gider, katılım (katılıyorum / belki / katılamam) toplanır, başlamadan ~1 saat önce hatırlatırız.",
    ],
    go: { label: "Gruplarımı aç", href: "/inbox?tab=groups" },
  },
  {
    key: "lists",
    icon: "list",
    title: "Listeler",
    steps: [
      "Profil → Listelerim → “Yeni liste”; ya da bir içeriğin sayfasında “Listeye ekle”.",
      "Listeye film, oyun, albüm, podcast… karışık ekleyebilir, sıralayıp notlar yazabilirsin.",
      "Herkese açık listeyi “Arkadaşına gönder” ile uygulama içinde yollayabilirsin; altında sohbet açılır. “Paylaş” ile link olarak da gönderebilirsin.",
      "Bir liste için de grup sohbeti başlatabilirsin.",
    ],
  },
  {
    key: "social",
    icon: "people",
    title: "Arkadaşlar ve Akış",
    steps: [
      "Akış sekmesinde kullanıcı adıyla arkadaşlarını bul ve takip et.",
      "Takip ettiklerinin izlediği, oynadığı, okuduğu, dinlediği şeyler ve yorumları gün gün Akış'ta görünür.",
      "Yorumları beğenebilir, cevap yazabilirsin. Rahatsız eden birini profilinden engelleyebilir ya da şikâyet edebilirsin.",
    ],
  },
  {
    key: "people",
    icon: "notifications",
    title: "Sanatçı, yönetmen, stüdyo takibi",
    steps: [
      "Bir sanatçının, yönetmenin, oyuncunun, stüdyonun ya da yazarın sayfasında “Takip et”e dokun.",
      "Her sabah yeni eserlerine bakarız: yeni albüm, film, dizi, oyun ya da kitap çıkınca ana sayfadaki zile bildirim düşer.",
      "Takip ettiklerini Bildirimler ekranının üstünde görürsün.",
    ],
    go: { label: "Bildirimleri aç", href: "/notifications" },
  },
  {
    key: "calendar",
    icon: "calendar",
    title: "Takvim ve “yakında” bildirimleri",
    steps: [
      "Ana sayfadaki takvim simgesine dokun.",
      "İzleyeceğin filmlerin Türkiye vizyon / dijital çıkış tarihleri, izlediğin dizilerin sıradaki bölümü ve yeni sezonu, animelerin yayın günü ve beklediğin oyunların çıkışı burada.",
      "Günü gelince bildirim gönderiyoruz. Tarihi kesin olmayan oyunlar (yalnızca yıl) en altta ayrı durur.",
    ],
    go: { label: "Takvimi aç", href: "/calendar" },
  },
  {
    key: "listen",
    icon: "headset",
    title: "Nerede izlenir, dinlenir?",
    steps: [
      "Film ve dizi sayfasında Türkiye'deki platformlar (abonelik, kiralama, satın alma) listelenir.",
      "İzleyeceğin bir film ya da dizi Türkiye'de yeni bir platforma (Netflix, Disney+, HBO Max…) gelince bildirim gönderiyoruz.",
      "Oyunlarda mağazalar arası fiyat karşılaştırması (Steam, Epic, GOG, Fanatical…) ve son bir yılın en düşük fiyatı, kitaplarda kitapçı aramaları, yazılarda yayının bağlantısı çıkar.",
      "İstek listendeki (ve sahip olmadığın) oyunlar herhangi bir mağazada indirime girince bildirim gönderiyoruz; ana sayfada “İstek listende indirimde” rafında görünür.",
      "Albümlerde şarkılara dokununca 30 saniyelik önizleme çalar; podcast bölümlerinin tamamını uygulamada dinleyebilirsin.",
    ],
  },
  {
    key: "reels",
    icon: "play-circle",
    title: "Reels",
    steps: [
      "Ana sayfadaki Reels kutucuğu: fragmanlar ve sahne kesitleri dikey kaydırılır; sesli başlar, dokununca durur.",
      "Telefonu yan çevirince video tam ekran olur; yan dururken yukarı / aşağı kaydırarak sonrakine geçebilirsin.",
      "Her videoda listene ekle, arkadaşına ya da grubuna “bunu izleyelim mi?” diye gönder.",
    ],
    go: { label: "Reels'i aç", href: "/reels" },
  },
  {
    key: "memes",
    icon: "happy",
    title: "Anlık ve kesit: seslendirme, dublaj, müzik",
    steps: [
      "Anlık (görsel): bir içeriğin sayfasında “Anlık yap”: sahne karesini seç, yazı, çıkartma ya da kendi fotoğrafını ekle; sürükle, iki parmakla büyüt / döndür. İstersen sesini de ekle.",
      "Kesit (video): içeriğin fragmanından bir kesit seç (en fazla 20 sn) ya da galeriden kendi videonu seç; video sessiz oynarken kendi sesinle seslendir ya da dosyalarından müzik / ses efekti koy.",
      "Seslendirme: efekt seç (ince, kalın, hızlı). Kayıt paylaşmadan önce telefonda temizlenir.",
      "Sesler: sesli bir anlığın ya da kesitin sayfasında “Bu sesi kullan”a bas; aynı sesi başka bir sahnede, fragman kesitinde ya da kendi videonda kullan.",
      "Aynı sahneye (ya da aynı videoya) yapılanlar tek kartta toplanır. İçerikle ilgisiz olanların bağlantısı kaldırılır, sende kalır; kurallara aykırı olanlar kaldırılır.",
    ],
    go: { label: "Sizden gelenler", href: "/community" },
  },
  {
    key: "community",
    icon: "color-palette",
    title: "Sizden gelenler (kendi eserlerin)",
    steps: [
      "Kısa film, dizi, animasyon, bağımsız oyun, kitap, makale ve müziğini paylaş; türüne uygun bağlantı (fragman, Steam, Spotify, satış / okuma linki) gerekir.",
      "Diğerleri yorum ve eleştiri yazar, beğenir; çıkış tarihi verirsen takvimlerine eklenebilir.",
      "Üretici paneli (Ayarlar → Üretici paneli): bütün eserlerinin görüntülenme, beğeni, yorum, eleştiri, kütüphaneye ekleyen ve öne çıkarma sonuçları. Yeni eser paylaşınca takipçilerine bildirim gider.",
      "Kendi eser sayfanda “Öne çıkar”: 7, 14 ya da 30 gün seç. Başvurun onaylanınca ödemeyi yaparsın (onaylanmazsa ücret yok); eserin o türü sevenlerin akışında sponsorlu kart ve Sizden gelenler'in üstündeki “Öne çıkanlar” şeridinde görünür. Üretici üyeliğinde ayda bir ücretsiz.",
    ],
    go: { label: "Sizden gelenler", href: "/community" },
  },
  {
    key: "voice",
    icon: "mic",
    title: "Sesli sohbet",
    steps: [
      "Grup sohbetinde sağ üstteki mikrofon: grubun sesli odası. Odada kimlerin olduğunu görüp “Katıl”a dokun; oda boşsa diğer üyelere haber gider.",
      "Bir öneri sohbetinde sağ üstteki telefon: birebir sesli sohbet, karşı tarafa çağrı bildirimi gider.",
      "Odada sessize alabilir, hoparlör / kulaklık seçebilir, istediğin zaman ayrılabilirsin. Yalnızca ses, görüntü yok.",
    ],
  },
  {
    key: "reading",
    icon: "school",
    title: "Okuma köşesi",
    steps: [
      "Ana sayfanın altında: Evrim Ağacı, Sarkaç, bianet, Quanta, Aeon, Nautilus, The Conversation, Scientific American ve Jacobin'den güncel yazılar.",
      "Konuya göre süz (Bilim, Fikir, Toplum…); yazıyı açınca özet, “Nereden okunur?” altında yayının bağlantısı.",
      "Okuyacaklarına ekleyebilir, puan verip yorum yazabilirsin.",
    ],
    go: { label: "Ana sayfaya git", href: "/" },
  },
  {
    key: "feedback",
    icon: "chatbubble-ellipses",
    title: "Geri bildirim",
    steps: [
      "Ayarlar → Geri bildirim gönder: hata, öneri ya da aklındaki başka bir şey.",
      "Her mesajı okuyoruz; cevap yazdığımızda bildirim gelir ve aynı ekranda görürsün.",
    ],
    go: { label: "Geri bildirim gönder", href: "/feedback" },
  },
];

/** Kısa kullanım rehberi: başlığa dokununca açılır. */
export default function GuideScreen() {
  const [open, setOpen] = useState<string | null>(null);

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.lead}>Merak ettiğin başlığa dokun.</Text>
        {TOPICS.map((t) => {
          const isOpen = open === t.key;
          return (
            <View key={t.key} style={[styles.card, isOpen && styles.cardOpen]}>
              <Pressable onPress={() => setOpen(isOpen ? null : t.key)} style={styles.head} hitSlop={4}>
                <View style={styles.iconWrap}>
                  <Ionicons name={t.icon} size={18} color={t.iconColor ?? colors.accent} />
                </View>
                <Text style={styles.title}>{t.title}</Text>
                <Ionicons name={isOpen ? "chevron-up" : "chevron-down"} size={18} color={colors.textMuted} />
              </Pressable>
              {isOpen ? (
                <View style={styles.body}>
                  {t.intro ? <Text style={styles.intro}>{t.intro}</Text> : null}
                  {t.steps.map((s, i) => (
                    <View key={s} style={styles.step}>
                      <Text style={styles.stepNo}>{i + 1}</Text>
                      <Text style={styles.stepText}>{s}</Text>
                    </View>
                  ))}
                  {(t.links ?? []).map((l) => (
                    <Pressable key={l.url} onPress={() => WebBrowser.openBrowserAsync(l.url)} style={styles.link}>
                      <Ionicons name="open-outline" size={15} color={colors.accent} />
                      <Text style={styles.linkText}>{l.label}</Text>
                    </Pressable>
                  ))}
                  {t.go ? (
                    <Pressable onPress={() => router.push(t.go!.href)} style={styles.go}>
                      <Text style={styles.goText}>{t.go.label}</Text>
                      <Ionicons name="arrow-forward" size={15} color={colors.text} />
                    </Pressable>
                  ) : null}
                </View>
              ) : null}
            </View>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 20, paddingTop: 100, gap: 10, paddingBottom: 40 },
  lead: { color: colors.textMuted, fontSize: 14, marginBottom: 4 },
  card: { backgroundColor: colors.surface, borderRadius: 14, borderWidth: 1, borderColor: "transparent" },
  cardOpen: { borderColor: colors.border },
  head: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14 },
  iconWrap: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.bg,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { flex: 1, color: colors.text, fontSize: 15, fontWeight: "700" },
  body: { paddingHorizontal: 14, paddingBottom: 16, gap: 10 },
  intro: { color: colors.textSoft, fontSize: 14, lineHeight: 20, fontStyle: "italic" },
  step: { flexDirection: "row", gap: 10 },
  stepNo: {
    color: colors.accent,
    fontSize: 12,
    fontWeight: "800",
    width: 20,
    height: 20,
    lineHeight: 18,
    textAlign: "center",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.accent,
  },
  stepText: { flex: 1, color: colors.textSoft, fontSize: 14, lineHeight: 20 },
  link: { flexDirection: "row", alignItems: "center", gap: 6 },
  linkText: { color: colors.accent, fontSize: 14, fontWeight: "700" },
  go: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 6,
    backgroundColor: colors.accent,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginTop: 4,
  },
  goText: { color: colors.text, fontSize: 13, fontWeight: "800" },
});
