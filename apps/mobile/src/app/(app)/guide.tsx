import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useLocalSearchParams, type Href } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { GuideDemo } from "@/components/guide-demo";
import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { HEADER_SPACE } from "@/constants/layout";
import { fonts } from "@/constants/fonts";
import { guideDemo } from "@/lib/guide-demos";
import { t } from "@/lib/i18n";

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

const topics = (): Topic[] => [
  {
    key: "library",
    icon: "albums",
    title: t("guide.library.title"),
    intro: t("guide.library.intro"),
    steps: [
      t("guide.library.step1"),
      t("guide.library.step2"),
      t("guide.library.step3"),
      t("guide.library.step4"),
      t("guide.library.step5"),
    ],
    go: { label: t("guide.library.go"), href: "/library" },
  },
  {
    key: "discover",
    icon: "options",
    title: t("guide.discover.title"),
    steps: [t("guide.discover.step1"), t("guide.discover.step2"), t("guide.discover.step3")],
    go: { label: t("guide.discover.go"), href: "/search" },
  },
  {
    key: "types",
    icon: "book",
    title: t("guide.types.title"),
    steps: [t("guide.types.step1"), t("guide.types.step2"), t("guide.types.step3")],
  },
  {
    key: "steam",
    icon: "logo-steam",
    iconColor: colors.textSoft,
    title: t("guide.steam.title"),
    steps: [t("guide.steam.step1"), t("guide.steam.step2"), t("guide.steam.step3"), t("guide.steam.step4")],
    links: [{ label: t("guide.steam.link1"), url: "https://steamcommunity.com/my/edit/settings" }],
    go: { label: t("guide.steam.go"), href: "/library" },
  },
  {
    key: "xbox",
    icon: "logo-xbox",
    iconColor: colors.ok,
    title: t("guide.xbox.title"),
    intro: t("guide.xbox.intro"),
    steps: [t("guide.xbox.step1"), t("guide.xbox.step2"), t("guide.xbox.step3"), t("guide.xbox.step4")],
    links: [{ label: t("guide.xbox.link1"), url: "https://xbl.io/" }],
  },
  {
    key: "video",
    icon: "film",
    iconColor: "#E50914",
    title: t("guide.video.title"),
    intro: t("guide.video.intro"),
    steps: [
      t("guide.video.step1"),
      t("guide.video.step2"),
      t("guide.video.step3"),
      t("guide.video.step4"),
      t("guide.video.step5"),
      t("guide.video.step6"),
    ],
    go: { label: t("guide.video.go"), href: "/video-import" },
  },
  {
    key: "spotify",
    icon: "musical-notes",
    iconColor: "#1DB954",
    title: t("guide.spotify.title"),
    intro: t("guide.spotify.intro"),
    steps: [
      t("guide.spotify.step1"),
      t("guide.spotify.step2"),
      t("guide.spotify.step3"),
      t("guide.spotify.step4"),
      t("guide.spotify.step5"),
    ],
    links: [{ label: t("guide.spotify.link1"), url: "https://www.spotify.com/account/privacy/" }],
    go: { label: t("guide.spotify.go"), href: "/music-import" },
  },
  {
    key: "youtube",
    icon: "logo-youtube",
    iconColor: "#FF0033",
    title: t("guide.youtube.title"),
    intro: t("guide.youtube.intro"),
    steps: [t("guide.youtube.step1"), t("guide.youtube.step2"), t("guide.youtube.step3"), t("guide.youtube.step4")],
    links: [{ label: t("guide.youtube.link1"), url: "https://takeout.google.com/" }],
    go: { label: t("guide.youtube.go"), href: "/music-import" },
  },
  {
    key: "assistant",
    icon: "sparkles",
    title: t("guide.assistant.title"),
    steps: [t("guide.assistant.step1"), t("guide.assistant.step2"), t("guide.assistant.step3")],
    go: { label: t("guide.assistant.go"), href: "/assistant" },
  },
  {
    key: "recommend",
    icon: "paper-plane",
    title: t("guide.recommend.title"),
    steps: [
      t("guide.recommend.step1"),
      t("guide.recommend.step2"),
      t("guide.recommend.step3"),
      t("guide.recommend.step4"),
      t("guide.recommend.step5"),
    ],
    go: { label: t("guide.recommend.go"), href: "/inbox" },
  },
  {
    key: "groups",
    icon: "chatbubbles",
    title: t("guide.groups.title"),
    steps: [
      t("guide.groups.step1"),
      t("guide.groups.step2"),
      t("guide.groups.step3"),
      t("guide.groups.step4"),
      t("guide.groups.step5"),
      t("guide.groups.step6"),
    ],
    go: { label: t("guide.groups.go"), href: "/inbox?tab=groups" },
  },
  {
    key: "lists",
    icon: "list",
    title: t("guide.lists.title"),
    steps: [t("guide.lists.step1"), t("guide.lists.step2"), t("guide.lists.step3"), t("guide.lists.step4")],
  },
  {
    key: "social",
    icon: "people",
    title: t("guide.social.title"),
    steps: [t("guide.social.step1"), t("guide.social.step2"), t("guide.social.step3"), t("guide.social.step4")],
  },
  {
    key: "invite",
    icon: "gift",
    title: t("guide.invite.title"),
    steps: [t("guide.invite.step1"), t("guide.invite.step2")],
    go: { label: t("guide.invite.go"), href: "/settings/help" },
  },
  {
    key: "people",
    icon: "notifications",
    title: t("guide.people.title"),
    steps: [t("guide.people.step1"), t("guide.people.step2"), t("guide.people.step3")],
    go: { label: t("guide.people.go"), href: "/notifications" },
  },
  {
    key: "calendar",
    icon: "calendar",
    title: t("guide.calendar.title"),
    steps: [
      t("guide.calendar.step1"),
      t("guide.calendar.step2"),
      t("guide.calendar.step3"),
      t("guide.calendar.step4"),
      t("guide.calendar.step5"),
      t("guide.calendar.step6"),
    ],
    go: { label: t("guide.calendar.go"), href: "/calendar" },
  },
  {
    key: "listen",
    icon: "headset",
    title: t("guide.listen.title"),
    steps: [
      t("guide.listen.step1"),
      t("guide.listen.step2"),
      t("guide.listen.step3"),
      t("guide.listen.step4"),
      t("guide.listen.step5"),
    ],
  },
  {
    key: "reels",
    icon: "play-circle",
    title: t("guide.reels.title"),
    steps: [t("guide.reels.step1"), t("guide.reels.step2"), t("guide.reels.step3"), t("guide.reels.step4")],
    go: { label: t("guide.reels.go"), href: "/reels" },
  },
  {
    key: "memes",
    icon: "happy",
    title: t("guide.memes.title"),
    steps: [
      t("guide.memes.step1"),
      t("guide.memes.step2"),
      t("guide.memes.step3"),
      t("guide.memes.step4"),
      t("guide.memes.step5"),
      t("guide.memes.step6"),
    ],
    go: { label: t("guide.memes.go"), href: "/community" },
  },
  {
    key: "community",
    icon: "color-palette",
    title: t("guide.community.title"),
    steps: [
      t("guide.community.step1"),
      t("guide.community.step2"),
      t("guide.community.step3"),
      t("guide.community.step4"),
    ],
    go: { label: t("guide.community.go"), href: "/community" },
  },
  {
    key: "voice",
    icon: "mic",
    title: t("guide.voice.title"),
    steps: [t("guide.voice.step1"), t("guide.voice.step2"), t("guide.voice.step3")],
  },
  {
    key: "reading",
    icon: "school",
    title: t("guide.reading.title"),
    steps: [t("guide.reading.step1"), t("guide.reading.step2"), t("guide.reading.step3")],
    go: { label: t("guide.reading.go"), href: "/" },
  },
  {
    key: "data",
    icon: "cloud-download",
    title: t("guide.data.title"),
    steps: [t("guide.data.step1"), t("guide.data.step2"), t("guide.data.step3")],
  },
  {
    key: "feedback",
    icon: "chatbubble-ellipses",
    title: t("guide.feedback.title"),
    steps: [t("guide.feedback.step1"), t("guide.feedback.step2")],
    go: { label: t("guide.feedback.go"), href: "/feedback" },
  },
];

/** Konu sırası: önce işe yarayanlar, en sonda hesapla ilgili olanlar. */
const groups = () => [
  { title: t("guideDemo.gStart"), keys: ["library", "assistant", "discover", "calendar"] },
  { title: t("guideDemo.gFriends"), keys: ["social", "recommend", "groups", "lists", "voice", "invite"] },
  { title: t("guideDemo.gEnjoy"), keys: ["listen", "people", "types", "reading", "reels"] },
  { title: t("guideDemo.gCreate"), keys: ["memes", "community"] },
  { title: t("guideDemo.gImport"), keys: ["steam", "video", "spotify", "youtube", "xbox"] },
  { title: t("guideDemo.gAccount"), keys: ["data", "feedback"] },
];

/**
 * Kullanım rehberi: başlığa dokununca özelliğin canlandırması oynar, yazılı adımlar isteyene altta açılır.
 * `?topic=` ile gelinirse (ekranlardaki soru işareti) o konu en üstte ve açık durur.
 */
export default function GuideScreen() {
  const { topic: asked } = useLocalSearchParams<{ topic?: string }>();
  const all = topics();
  const first = all.find((x) => x.key === asked);
  const [open, setOpen] = useState<string | null>(first?.key ?? "library");

  const card = (topic: Topic) => (
    <TopicCard
      key={topic.key}
      topic={topic}
      open={open === topic.key}
      onToggle={() => setOpen(open === topic.key ? null : topic.key)}
    />
  );
  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.lead}>{t("guide.lead")}</Text>
        {first ? card(first) : null}
        {groups().map((g) => (
          <View key={g.title} style={styles.group}>
            <Text style={styles.groupTitle}>{g.title}</Text>
            {g.keys.map((k) => {
              const topic = all.find((x) => x.key === k);
              return topic && topic !== first ? card(topic) : null;
            })}
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

function TopicCard({ topic, open, onToggle }: { topic: Topic; open: boolean; onToggle: () => void }) {
  const [reading, setReading] = useState(false);
  const demo = open ? guideDemo(topic.key) : null;
  // Canlandırması olmayan konularda (dosya indirme gibi) yazılı adımlar doğrudan görünür.
  const written = !demo || reading;
  return (
    <View style={[styles.card, open && styles.cardOpen]}>
      <Pressable
        onPress={onToggle}
        style={styles.head}
        hitSlop={4}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
      >
        <View style={styles.iconWrap}>
          <Ionicons name={topic.icon} size={18} color={topic.iconColor ?? colors.accent} />
        </View>
        <Text style={styles.title}>{topic.title}</Text>
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={18} color={colors.textMuted} />
      </Pressable>
      {open ? (
        <View style={styles.body}>
          {demo ? <GuideDemo steps={demo} /> : null}
          {topic.go ? (
            <Pressable onPress={() => router.push(topic.go!.href)} style={styles.go}>
              <Text style={styles.goText}>{topic.go.label}</Text>
              <Ionicons name="arrow-forward" size={15} color={colors.text} />
            </Pressable>
          ) : null}
          {demo ? (
            <Pressable
              onPress={() => setReading(!reading)}
              hitSlop={8}
              style={styles.link}
              accessibilityRole="button"
              accessibilityState={{ expanded: reading }}
            >
              <Text style={styles.linkText}>{t(reading ? "guideDemo.detailsHide" : "guideDemo.details")}</Text>
              <Ionicons name={reading ? "chevron-up" : "chevron-down"} size={15} color={colors.accent} />
            </Pressable>
          ) : null}
          {written ? (
            <>
              {topic.intro ? <Text style={styles.intro}>{topic.intro}</Text> : null}
              {topic.steps.map((s, i) => (
                <View key={s} style={styles.step}>
                  <Text style={styles.stepNo}>{i + 1}</Text>
                  <Text style={styles.stepText}>{s}</Text>
                </View>
              ))}
              {(topic.links ?? []).map((l) => (
                <Pressable key={l.url} onPress={() => WebBrowser.openBrowserAsync(l.url)} style={styles.link}>
                  <Ionicons name="open-outline" size={15} color={colors.accent} />
                  <Text style={styles.linkText}>{l.label}</Text>
                </Pressable>
              ))}
            </>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 20, paddingTop: HEADER_SPACE, gap: 10, paddingBottom: 40 },
  lead: { color: colors.textMuted, fontSize: 14, marginBottom: 4 },
  group: { gap: 10 },
  groupTitle: { color: colors.text, fontSize: 18, fontFamily: fonts.display, marginTop: 14 },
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
    backgroundColor: colors.accentFill,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginTop: 4,
  },
  goText: { color: colors.text, fontSize: 13, fontWeight: "800" },
});
