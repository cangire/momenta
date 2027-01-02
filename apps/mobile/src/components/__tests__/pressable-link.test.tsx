import { act, fireEvent, screen } from "@testing-library/react-native";
import { Link, type Href } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import { StyleSheet, Text, type PressableProps } from "react-native";

import { Pressable } from "@/components/pressable";

// Link asChild işlev biçimli stili düşürüyordu: kartlar basılınca tepki vermiyordu.
const STYLES: [string, PressableProps["style"]][] = [
  ["düz stil", { padding: 4 }],
  ["işlev biçimli stil", ({ pressed }) => pressed && { opacity: 0.6 }],
];

it.each(STYLES)("bağlantı içindeki kart da basılıyken solar: %s", async (_name, style) => {
  function Index() {
    return (
      <Link href={"/other" as Href} asChild>
        <Pressable testID="card" style={style}>
          <Text>Kart</Text>
        </Pressable>
      </Link>
    );
  }
  await renderRouter({ index: Index, other: () => null });
  const opacity = () => StyleSheet.flatten(screen.getByTestId("card").props.style)?.opacity;
  expect(opacity()).toBeUndefined();
  await act(async () => fireEvent(screen.getByTestId("card"), "responderGrant", { persist() {}, nativeEvent: {} }));
  expect(opacity()).toBeLessThan(1);
});
