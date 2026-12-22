// Sesli oda, web sürümü: tarayıcıda LiveKit'in JavaScript istemcisi (livekit-client). Telefondakiyle aynı oda;
// bilgisayardan ikinci kişi olarak katılıp denemek için. (Metro web'de bu dosyayı .tsx yerine kullanır.)
import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { Room, RoomEvent, Track, type Participant, type RemoteTrack } from "livekit-client";
import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";

import { Pressable } from "@/components/pressable";
import { dateLocale, t } from "@/lib/i18n";
import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";

interface Person {
  id: string;
  name: string;
  avatarUrl: string | null;
  speaking: boolean;
  muted: boolean;
  local: boolean;
}

function toPerson(p: Participant, speakers: Set<string>): Person {
  let avatarUrl: string | null = null;
  try {
    avatarUrl = (JSON.parse(p.metadata ?? "{}") as { avatarUrl?: string | null }).avatarUrl ?? null;
  } catch {
    avatarUrl = null;
  }
  return {
    id: p.identity,
    name: p.name || t("voiceRoom.participant"),
    avatarUrl,
    speaking: speakers.has(p.identity),
    muted: !p.isMicrophoneEnabled,
    local: p.isLocal,
  };
}

export default function VoiceRoomView({ url, token, onLeave }: { url: string; token: string; onLeave: () => void }) {
  const [room] = useState(() => new Room({ adaptiveStream: true, dynacast: true }));
  const [people, setPeople] = useState<Person[]>([]);
  const [micOn, setMicOn] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const audioEls: HTMLMediaElement[] = [];
    let speakers = new Set<string>();
    const refresh = () =>
      setPeople([room.localParticipant, ...room.remoteParticipants.values()].map((p) => toPerson(p, speakers)));

    room
      .on(RoomEvent.TrackSubscribed, (track: RemoteTrack) => {
        if (track.kind === Track.Kind.Audio) {
          const el = track.attach();
          el.style.display = "none";
          document.body.appendChild(el);
          audioEls.push(el);
        }
      })
      .on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack) => {
        track.detach().forEach((el) => el.remove());
      })
      .on(RoomEvent.ActiveSpeakersChanged, (list: Participant[]) => {
        speakers = new Set(list.map((p) => p.identity));
        refresh();
      })
      .on(RoomEvent.ParticipantConnected, refresh)
      .on(RoomEvent.ParticipantDisconnected, refresh)
      // Karşı tarafın mikrofonu sonradan açılınca / kapanınca da güncelle.
      .on(RoomEvent.TrackPublished, refresh)
      .on(RoomEvent.TrackUnpublished, refresh)
      .on(RoomEvent.TrackSubscribed, refresh)
      .on(RoomEvent.TrackMuted, refresh)
      .on(RoomEvent.TrackUnmuted, refresh)
      .on(RoomEvent.LocalTrackPublished, refresh)
      .on(RoomEvent.Disconnected, () => onLeave());

    room
      .connect(url, token)
      .then(async () => {
        refresh();
        try {
          await room.localParticipant.setMicrophoneEnabled(true);
        } catch {
          // Mikrofon izni yok: odada dinleyici olarak kal.
          setMicOn(false);
          setError(t("voiceRoom.micDenied"));
        }
        refresh();
      })
      .catch((e) => setError(e instanceof Error ? e.message : t("voiceRoom.connectFailed")));

    return () => {
      room.removeAllListeners();
      room.disconnect().catch(() => {});
      audioEls.forEach((el) => el.remove());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- oda bir kez kurulur
  }, []);

  async function toggleMic() {
    const next = !micOn;
    setMicOn(next);
    await room.localParticipant.setMicrophoneEnabled(next).catch(() => {});
  }

  return (
    <View style={styles.room}>
      <ScrollView contentContainerStyle={styles.grid}>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {people.map((p) => (
          <View key={p.id} style={styles.person}>
            <View style={[styles.avatarRing, p.speaking && styles.speaking]}>
              {p.avatarUrl ? (
                <Image source={p.avatarUrl} style={styles.avatar} contentFit="cover" />
              ) : (
                <View style={[styles.avatar, styles.initials]}>
                  <Text style={styles.initialsText}>{p.name.slice(0, 1).toLocaleUpperCase(dateLocale())}</Text>
                </View>
              )}
              {p.muted ? (
                <View style={styles.mutedBadge}>
                  <Ionicons name="mic-off" size={12} color={colors.text} />
                </View>
              ) : null}
            </View>
            <Text style={styles.name} numberOfLines={1}>
              {p.local ? `${p.name} ${t("voiceRoom.you")}` : p.name}
            </Text>
          </View>
        ))}
      </ScrollView>
      <View style={styles.controls}>
        <Pressable onPress={toggleMic} style={styles.control}>
          <View style={[styles.controlButton, !micOn && styles.controlOff]}>
            <Ionicons name={micOn ? "mic" : "mic-off"} size={26} color={micOn ? colors.text : colors.bg} />
          </View>
          <Text style={styles.controlText}>{micOn ? t("voiceRoom.mute") : t("voiceRoom.unmute")}</Text>
        </Pressable>
        <Pressable
          onPress={async () => {
            await room.disconnect().catch(() => {});
            onLeave();
          }}
          style={styles.control}
        >
          <View style={[styles.controlButton, styles.controlDanger]}>
            <Ionicons name="call" size={26} color={colors.text} style={{ transform: [{ rotate: "135deg" }] }} />
          </View>
          <Text style={styles.controlText}>{t("voiceRoom.leave")}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  room: { flex: 1, justifyContent: "space-between" },
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 22, padding: 24 },
  error: { color: colors.textMuted, width: "100%", textAlign: "center" },
  person: { width: 96, alignItems: "center", gap: 8 },
  avatarRing: { padding: 4, borderRadius: 52, borderWidth: 3, borderColor: "transparent" },
  speaking: { borderColor: colors.ok },
  avatar: { width: 80, height: 80, borderRadius: 40, backgroundColor: colors.surface },
  initials: { alignItems: "center", justifyContent: "center" },
  initialsText: { color: colors.text, fontSize: 28, fontFamily: fonts.display },
  mutedBadge: {
    position: "absolute",
    right: 4,
    bottom: 4,
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.dangerFill,
  },
  name: { color: colors.text, fontSize: 13, fontWeight: "700", textAlign: "center" },
  controls: { flexDirection: "row", justifyContent: "space-evenly", paddingVertical: 24 },
  control: { alignItems: "center", gap: 6 },
  controlButton: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
  },
  controlOff: { backgroundColor: colors.text },
  controlDanger: { backgroundColor: colors.dangerFill },
  controlText: { color: colors.textMuted, fontSize: 12, fontWeight: "600" },
});
