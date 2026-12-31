import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { dateLocale, formatDate, formatTime, t } from "@/lib/i18n";
import { Button, ErrorText } from "@/components/form";
import { colors } from "@/constants/colors";
import { HEADER_SPACE } from "@/constants/layout";
import { fonts } from "@/constants/fonts";
import { endSystemCall, onCallEnded, reportCallConnected, startSystemCall } from "@/lib/callkit";
import {
  ensureVoiceGlobals,
  getActiveRoom,
  getCallHistory,
  getVoiceStatus,
  joinVoice,
  leaveVoice,
  roomKey,
  setActiveRoom,
  voiceAvailable,
  type VoiceCall,
  type VoiceKind,
  type VoicePerson,
} from "@/lib/voice";

// LiveKit'i içe aktaran ekran yalnızca gerektiğinde (ve modül varken) yüklenir.
const VoiceRoomView = lazy(() => import("@/components/voice-room-view"));

/**
 * Sesli sohbet: önce odada kimlerin olduğu görünür, "Katıl"a basınca bağlanılır (oda boşsa diğerlerine davet gider).
 * Grup: /voice?kind=group&id=<grup>; birebir: /voice?kind=dm&id=<kişi>.
 */
export default function VoiceScreen() {
  // `auto=1&call=<kimlik>`: telefon aramasından (CallKit) "Cevapla" ile gelindi; odaya hemen girilir.
  const {
    kind: kindParam,
    id,
    name,
    auto,
    call: incomingCall,
  } = useLocalSearchParams<{ kind?: string; id: string; name?: string; auto?: string; call?: string }>();
  const kind: VoiceKind = kindParam === "dm" ? "dm" : "group";
  const [inRoom, setInRoom] = useState<VoicePerson[] | null>(null);
  const [session, setSession] = useState<{ url: string; token: string } | null>(null);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Sistem arama ekranındaki arama (gelen ya da giden birebir); odadan çıkınca kapatılır.
  const callId = useRef<string | null>(incomingCall ?? null);
  // Bu oda zaten başka bir ekranda açık: bu ekran hiçbir şey yapmadan geri döner.
  const duplicate = useRef(false);
  const joined = useRef(false);
  const [history, setHistory] = useState<VoiceCall[]>([]);

  useEffect(() => {
    if (!voiceAvailable) return;
    let cancelled = false;
    getCallHistory(kind, id)
      .then((h) => !cancelled && setHistory(h))
      .catch(() => {});
    getVoiceStatus(kind, id)
      .then((p) => !cancelled && setInRoom(p))
      .catch((e) => {
        if (cancelled) return;
        setInRoom([]);
        setError(e instanceof Error ? e.message : t("voiceScreen.statusFailed"));
      });
    return () => {
      cancelled = true;
    };
  }, [kind, id]);

  // Aramadan gelindiyse odaya hemen gir; telefon ekranında "Kapat"a basılırsa odadan çık.
  useEffect(() => {
    if (getActiveRoom() === roomKey(kind, id)) {
      // Aynı oda zaten açık (ör. arama cevaplanınca açıldı, sonra bildirime dokunuldu): açık olana dön.
      duplicate.current = true;
      router.back();
      return;
    }
    if (auto === "1" && voiceAvailable) join();
    const off = onCallEnded((uuid) => {
      if (uuid === callId.current) {
        callId.current = null;
        router.back();
      }
    });
    return () => {
      off();
      // Odadan çıkıldı: sunucu kimse kalmadıysa aramayı bitirir (süre, cevapsız arama bildirimi).
      if (joined.current) leaveVoice(kind, id);
      endSystemCall(callId.current);
      if (getActiveRoom() === roomKey(kind, id)) setActiveRoom(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- yalnızca açılışta
  }, []);

  async function join() {
    setJoining(true);
    setError(null);
    try {
      await ensureVoiceGlobals();
      const r = await joinVoice(kind, id);
      // Giden birebir arama: kilit ekranında / Dynamic Island'da arama olarak görünsün.
      if (kind === "dm" && !callId.current) callId.current = startSystemCall(id, name || t("voiceScreen.voiceChat"));
      reportCallConnected(callId.current);
      setActiveRoom(roomKey(kind, id));
      joined.current = true;
      setSession({ url: r.url, token: r.token });
    } catch (e) {
      setError(e instanceof Error ? e.message : t("voiceScreen.connectFailed"));
    } finally {
      setJoining(false);
    }
  }

  const title = name ? (kind === "group" ? t("voiceScreen.groupTitle", { name }) : name) : t("voiceScreen.voiceChat");

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <Stack.Screen options={{ headerTitle: title }} />
      {!voiceAvailable ? (
        <View style={styles.center}>
          <Ionicons name="mic-off-outline" size={40} color={colors.textMuted} />
          <Text style={styles.muted}>{t("voiceScreen.needsUpdate")}</Text>
        </View>
      ) : session ? (
        <Suspense fallback={<ActivityIndicator color={colors.accent} style={styles.spinner} />}>
          <VoiceRoomView url={session.url} token={session.token} onLeave={() => router.back()} />
        </Suspense>
      ) : (
        <View style={styles.lobby}>
          <View style={styles.icon}>
            <Ionicons name={kind === "group" ? "people" : "call"} size={40} color={colors.accent} />
          </View>
          <Text style={styles.heading}>
            {kind === "group" ? t("voiceScreen.groupRoom") : t("voiceScreen.voiceChat")}
          </Text>
          {inRoom === null ? (
            <ActivityIndicator color={colors.accent} />
          ) : inRoom.length === 0 ? (
            <Text style={styles.muted}>
              {kind === "group" ? t("voiceScreen.emptyGroup") : t("voiceScreen.emptyDm")}
            </Text>
          ) : (
            <>
              <Text style={styles.muted}>{t("voiceScreen.inRoom")}</Text>
              <View style={styles.people}>
                {inRoom.map((p) => (
                  <View key={p.id} style={styles.person}>
                    {p.avatarUrl ? (
                      <Image source={p.avatarUrl} style={styles.avatar} contentFit="cover" />
                    ) : (
                      <View style={[styles.avatar, styles.initials]}>
                        <Text style={styles.initialsText}>{p.name.slice(0, 1).toLocaleUpperCase(dateLocale())}</Text>
                      </View>
                    )}
                    <Text style={styles.personName} numberOfLines={1}>
                      {p.name}
                    </Text>
                  </View>
                ))}
              </View>
            </>
          )}
          <ErrorText>{error}</ErrorText>
          <Button title={t("voiceScreen.join")} onPress={join} loading={joining} />
          <Text style={styles.note}>{t("voiceScreen.note")}</Text>
          {history.length ? (
            <View style={styles.history}>
              <Text style={styles.historyTitle}>{t("voiceScreen.history")}</Text>
              {history.map((c) => (
                <View key={c.id} style={styles.historyRow}>
                  <Ionicons
                    name={c.answeredAt ? "call-outline" : "call"}
                    size={15}
                    color={c.answeredAt ? colors.textMuted : colors.danger}
                  />
                  <Text style={styles.historyText} numberOfLines={1}>
                    {t("voiceScreen.calledYou", { name: c.callerName, outcome: callOutcome(c) })}
                  </Text>
                  <Text style={styles.historyTime}>{callTime(c.startedAt)}</Text>
                </View>
              ))}
            </View>
          ) : null}
        </View>
      )}
    </SafeAreaView>
  );
}

/** "Cevapsız", "3 dk", "1 sa 5 dk", "Sürüyor". */
function callOutcome(c: VoiceCall): string {
  if (!c.answeredAt) return c.endedAt ? t("voiceScreen.missed") : t("voiceScreen.ringing");
  if (!c.endedAt) return t("voiceScreen.ongoing");
  const min = Math.max(1, Math.round((Date.parse(c.endedAt) - Date.parse(c.answeredAt)) / 60000));
  return min >= 60
    ? t("voiceScreen.durationHM", { h: Math.floor(min / 60), m: min % 60 })
    : t("voiceScreen.durationM", { m: min });
}

function callTime(iso: string): string {
  const d = new Date(iso);
  const time = formatTime(d, { hour: "2-digit", minute: "2-digit" });
  return d.toDateString() === new Date().toDateString()
    ? time
    : `${formatDate(d, { day: "numeric", month: "short" })} ${time}`;
}

const styles = StyleSheet.create({
  history: { marginTop: 8, gap: 8, padding: 12, borderRadius: 12, backgroundColor: colors.surface },
  historyTitle: { color: colors.text, fontSize: 14, fontWeight: "800" },
  historyRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  historyText: { color: colors.textSoft, fontSize: 13, flex: 1 },
  historyTime: { color: colors.textMuted, fontSize: 12 },
  container: { flex: 1, backgroundColor: colors.bg, paddingTop: HEADER_SPACE - 10 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 24 },
  spinner: { marginTop: 60 },
  lobby: { flex: 1, alignItems: "stretch", gap: 16, padding: 24 },
  icon: {
    alignSelf: "center",
    width: 88,
    height: 88,
    borderRadius: 44,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
  },
  heading: { color: colors.text, fontSize: 22, fontFamily: fonts.display, textAlign: "center" },
  muted: { color: colors.textMuted, fontSize: 14, textAlign: "center", lineHeight: 20 },
  people: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 14 },
  person: { width: 72, alignItems: "center", gap: 6 },
  avatar: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.surface },
  initials: { alignItems: "center", justifyContent: "center" },
  initialsText: { color: colors.text, fontSize: 22, fontFamily: fonts.display },
  personName: { color: colors.text, fontSize: 12, fontWeight: "600" },
  note: { color: colors.textMuted, fontSize: 12, textAlign: "center" },
});
