import type { PersonSummary } from "@momenta/shared";
import { Link } from "expo-router";
import { Text, View } from "react-native";

import { PersonAvatar } from "@/components/people-row";
import { Pressable } from "@/components/pressable";

import { styles } from "./styles";

/** Kişiler (yönetmen, oyuncu, yazar, sanatçı…): dikey liste. */
export function PeopleList({ people }: { people: PersonSummary[] }) {
  return (
    <View style={styles.people}>
      {people.map((p) => (
        <Link key={p.id} href={{ pathname: "/person/[id]", params: { id: p.id } }} asChild>
          <Pressable style={({ pressed }) => pressed && { opacity: 0.6 }}>
            <View style={styles.personRow}>
              <PersonAvatar name={p.name} photoUrl={p.photoUrl} size={52} />
              <View style={styles.flex}>
                <Text style={styles.personName} numberOfLines={1}>
                  {p.name}
                </Text>
                <Text style={styles.personRole}>{p.role}</Text>
                {p.knownFor ? (
                  <Text style={styles.personKnown} numberOfLines={1}>
                    {p.knownFor}
                  </Text>
                ) : null}
              </View>
            </View>
          </Pressable>
        </Link>
      ))}
    </View>
  );
}
