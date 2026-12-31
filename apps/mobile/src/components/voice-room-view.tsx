// Bu dosya LiveKit'i doğrudan içe aktarır: yalnızca `voiceAvailable` iken, voice-room-lazy.tsx üzerinden yüklenir.
import Ionicons from "@expo/vector-icons/Ionicons";
import {
  AndroidAudioTypePresets,
  AudioSession,
  LiveKitRoom,
  useIsSpeaking,
  useLocalParticipant,
  useParticipants,
  useRoomContext,
} from "@livekit/react-native";
import { Image } from "expo-image";
import type { Participant } from "livekit-client";
import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";

import { Pressable } from "@/components/pressable";
import { dateLocale, t } from "@/lib/i18n";
import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";

/** Sesli oda: katılımcılar (konuşan vurgulu), sessize al, hoparlör, ayrıl. Yalnızca ses. */
export default function VoiceRoomView({ url, token, onLeave }: { url: string; token: string; onLeave: () => void }) {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    // Görüşme modu: ekran kilitlenince / uygulama arka plana geçince ses sürsün (Info.plist'te "audio" arka plan
    // izni var), hoparlör varsayılan, Bluetooth kulaklık desteklenir.
    AudioSession.configureAudio({
      android: { audioTypeOptions: AndroidAudioTypePresets.communication },
      ios: { defaultOutput: "speaker" },
    })
      .then(() =>
        AudioSession.setAppleAudioConfiguration({
          audioCategory: "playAndRecord",
          audioCategoryOptions: ["allowBluetooth", "allowBluetoothA2DP", "defaultToSpeaker"],
          audioMode: "voiceChat",
        }),
      )
      .catch(() => {})
      .then(() => AudioSession.startAudioSession())
      .catch(() => {})
      .finally(() => active && setReady(true));
    return () => {
      active = false;
      AudioSession.stopAudioSession().catch(() => {});
    };
  }, []);

  if (!ready) return null;
  return (
    <LiveKitRoom serverUrl={url} token={token} connect audio video={false} onDisconnected={onLeave}>
      <RoomBody onLeave={onLeave} />
    </LiveKitRoom>
  );
}

function RoomBody({ onLeave }: { onLeave: () => void }) {
  const room = useRoomContext();
  const participants = useParticipants();
  const { localParticipant, isMicrophoneEnabled } = useLocalParticipant();
  const [speaker, setSpeaker] = useState(true);

  async function toggleSpeaker() {
    const next = !speaker;
    setSpeaker(next);
    await AudioSession.selectAudioOutput(next ? "force_speaker" : "default").catch(() => {});
  }

  return (
    <View style={styles.room}>
      <ScrollView contentContainerStyle={styles.grid}>
        {participants.map((p) => (
          <Person key={p.identity} participant={p} />
        ))}
      </ScrollView>
      <View style={styles.controls}>
        <Control
          icon={isMicrophoneEnabled ? "mic" : "mic-off"}
          label={isMicrophoneEnabled ? t("voiceRoom.mute") : t("voiceRoom.unmute")}
          onPress={() => localParticipant.setMicrophoneEnabled(!isMicrophoneEnabled)}
          off={!isMicrophoneEnabled}
        />
        <Control
          icon={speaker ? "volume-high" : "ear-outline"}
          label={speaker ? t("voiceRoom.speaker") : t("voiceRoom.earpiece")}
          onPress={toggleSpeaker}
        />
        <Control
          icon="call"
          label={t("voiceRoom.leave")}
          danger
          onPress={async () => {
            await room.disconnect().catch(() => {});
            onLeave();
          }}
        />
      </View>
    </View>
  );
}

function Person({ participant }: { participant: Participant }) {
  const speaking = useIsSpeaking(participant);
  let avatar: string | null = null;
  try {
    avatar = (JSON.parse(participant.metadata ?? "{}") as { avatarUrl?: string | null }).avatarUrl ?? null;
  } catch {
    avatar = null;
  }
  const name = participant.name || t("voiceRoom.participant");
  return (
    <View style={styles.person}>
      <View style={[styles.avatarRing, speaking && styles.speaking]}>
        {avatar ? (
          <Image source={avatar} style={styles.avatar} contentFit="cover" />
        ) : (
          <View style={[styles.avatar, styles.initials]}>
            <Text style={styles.initialsText}>{name.slice(0, 1).toLocaleUpperCase(dateLocale())}</Text>
          </View>
        )}
        {!participant.isMicrophoneEnabled ? (
          <View style={styles.mutedBadge}>
            <Ionicons name="mic-off" size={12} color={colors.text} />
          </View>
        ) : null}
      </View>
      <Text style={styles.name} numberOfLines={1}>
        {participant.isLocal ? `${name} ${t("voiceRoom.you")}` : name}
      </Text>
    </View>
  );
}

function Control({
  icon,
  label,
  onPress,
  danger = false,
  off = false,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  danger?: boolean;
  off?: boolean;
}) {
  return (
    <Pressable onPress={onPress} style={styles.control} accessibilityLabel={label}>
      <View style={[styles.controlButton, off && styles.controlOff, danger && styles.controlDanger]}>
        <Ionicons
          name={icon}
          size={26}
          color={off ? colors.bg : colors.text}
          style={danger ? { transform: [{ rotate: "135deg" }] } : undefined}
        />
      </View>
      <Text style={styles.controlText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  room: { flex: 1, justifyContent: "space-between" },
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 22, padding: 24 },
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
